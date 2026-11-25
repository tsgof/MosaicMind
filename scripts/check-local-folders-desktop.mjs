import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { glassDesktopContext } from './glass-desktop-context.mjs';
import { checkDisconnectWhileOpening, checkFolderHandoffs, createLibraryProject, finalMarkdown, initialMarkdown } from './local-folder-handoff-cases.mjs';

const [manifest, phase] = process.argv.slice(2);
const { m, page, browser } = await glassDesktopContext(manifest);
const errors = [];
page.on('pageerror', error => errors.push(error.message));
page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
const root = path.join(m.out, 'Synthetic materials');
const note = path.join(root, 'Research', 'Original.md');
const library = page.getByRole('region', { name: '本地文件夹', exact: true });
const connect = library.getByRole('button', { name: '连接本地文件夹…', exact: true });
const rootButton = library.getByRole('button', { name: 'Synthetic materials', exact: true });
const shot = name => page.screenshot({ path: path.join(m.out, `${name}.png`) });
const registry = path.join(process.env.APPDATA, m.appId, 'library-folder-connections-v1.json');
const waitReady = () => page.waitForFunction(() => document.querySelector('.local-folders button')?.getAttribute('aria-disabled') === 'false');
async function pick(cancel = false) {
  const picker = promisify(execFile)('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File',
    'scripts/appearance-native-picker.ps1', '-Manifest', manifest, '-File', root, '-Folder', ...(cancel ? ['-CancelFolder'] : [])],
    { windowsHide: true, timeout: 45000 });
  void picker.catch(() => {});
  await connect.click();
  await picker;
  await waitReady();
}

try {
  await page.setViewportSize({ width: 1280, height: 900 });
  await connect.waitFor();
  await waitReady();
  if (phase === 'local-folders') {
    const projectId = await createLibraryProject(page);
    await waitReady();
    fs.mkdirSync(path.dirname(note), { recursive: true });
    fs.writeFileSync(note, initialMarkdown);
    for (let i = 0; i < 42; i++) fs.writeFileSync(path.join(root, `Record-${String(i).padStart(2, '0')}.md`), 'synthetic');
    fs.writeFileSync(path.join(root, 'not-markdown.txt'), 'ignored');
    await pick(true);
    assert.equal(await rootButton.count(), 0);
    assert.equal(fs.existsSync(registry), false);
    await pick();
    await rootButton.waitFor();
    await page.waitForFunction(() => document.activeElement?.textContent?.trim() === 'Synthetic materials');
    await rootButton.press('ArrowRight');
    await library.getByText('Record-38.md', { exact: true }).waitFor();
    assert.equal(await library.getByText('Record-41.md', { exact: true }).count(), 0);
    await library.getByRole('button', { name: '加载更多目录条目' }).click();
    await library.getByText('Record-41.md', { exact: true }).waitFor();
    await library.getByRole('button', { name: 'Research', exact: true }).press('ArrowRight');
    await library.getByText('Original.md', { exact: true }).waitFor();
    assert.equal(await library.getByText('not-markdown.txt', { exact: true }).count(), 0);
    await shot('local-folders-wide');
    await checkFolderHandoffs({ page, m, note, library, rootButton, connect, projectId, shot });
    await page.setViewportSize({ width: 760, height: 860 });
    await page.keyboard.press('Control+k');
    await page.getByRole('dialog', { name: '文档库', exact: true }).waitFor();
    await page.getByRole('textbox', { name: '搜索笔记' }).fill('Synthetic original');
    await library.waitFor({ state: 'hidden' });
    await page.getByRole('textbox', { name: '搜索笔记' }).press('Escape');
    await library.waitFor();
    await shot('local-folders-drawer');
  } else if (phase === 'local-folders-restart') {
    await rootButton.waitFor();
    assert.equal(await rootButton.getAttribute('aria-expanded'), 'false');
    await checkDisconnectWhileOpening({ page, m, note, library, rootButton, connect, shot });
    await shot('local-folders-after-disconnect');
  } else {
    assert.equal(phase, 'local-folders-disconnected');
    assert.equal(await rootButton.count(), 0);
  }
  assert.equal(fs.readFileSync(note, 'utf8'), finalMarkdown);
  assert.deepEqual(errors, []);
  console.log(`Passed ${phase}; no console errors; final original bytes verified.`);
} catch (error) {
  await shot(`failure-${phase}`).catch(() => {});
  throw error;
} finally {
  await browser.close();
}
