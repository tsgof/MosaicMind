import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { glassDesktopContext } from './glass-desktop-context.mjs';
import { createLibraryProject } from './local-folder-handoff-cases.mjs';

const [manifest, phase] = process.argv.slice(2);
const launch = JSON.parse(fs.readFileSync(manifest, 'utf8').replace(/^\uFEFF/, ''));
assert.match(launch.appId, /^com\.mosaicmind\.releasesmoke\.appearance\d+$/);
assert.equal(fs.realpathSync(launch.out), fs.realpathSync(path.dirname(manifest)));
assert.equal(path.dirname(fs.realpathSync(launch.out)), fs.realpathSync('docs/audit'));
const root = path.join(launch.out, 'Synthetic restart materials');
const retired = path.join(launch.out, 'retired-root');
const fixture = path.join(launch.out, 'restart-fixture.json');
const originalSource = '# Original offline fixture\r\n';
const replacementSource = '# Different offline fixture\r\n';
const sha = file => createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const save = (file, data) => fs.writeFileSync(file, JSON.stringify(data, null, 2));

if (phase === 'replace-offline') {
  const close = read(path.join(launch.out, `close-${launch.pid}.json`));
  assert.deepEqual([close.closed, close.forced, close.pid, close.appId], [true, false, launch.pid, launch.appId]);
  assert.equal(fs.realpathSync(root), root);
  const oldSha = sha(path.join(root, 'Original.md'));
  fs.renameSync(root, retired);
  fs.mkdirSync(root);
  fs.writeFileSync(path.join(root, 'Original.md'), replacementSource, { flag: 'wx' });
  fs.writeFileSync(path.join(root, 'Replacement only.md'), replacementSource, { flag: 'wx' });
  save(path.join(launch.out, 'offline-replacement.json'), {
    afterClosedPid: close.pid, root, retired, oldSha, newSha: sha(path.join(root, 'Original.md')),
    replacementOnlySha: sha(path.join(root, 'Replacement only.md')),
  });
  process.exit(0);
}

const { m, page, browser } = await glassDesktopContext(manifest);
const errors = [], checks = [];
page.on('pageerror', err => errors.push(err.message));
page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
const library = page.getByRole('region', { name: '本地文件夹', exact: true });
const button = (name, parent = library) => parent.getByRole('button', { name, exact: true });
const connect = button('连接本地文件夹…');
const roots = button('Synthetic restart materials');
const original = button('打开原件：Original.md');
const copyMore = button('更多文件操作：Original.md');
const shot = name => page.screenshot({ path: path.join(m.out, `${name}.png`) });
const invoke = (command, args) => page.evaluate(async ({ command, args }) => {
  try { return { value: await window.__TAURI_INTERNALS__.invoke(command, args) }; }
  catch (error) { return { error: String(error) }; }
}, { command, args });
const snapshot = async () => {
  const tables = ['projects', 'notes', 'folders', 'note_organization', 'note_operations'];
  const result = {};
  for (const table of tables) {
    const { value, error } = await invoke('plugin:sql|select', { db: 'sqlite:mosaicmind.db', query: `SELECT * FROM ${table} ORDER BY rowid`, values: [] });
    assert.equal(error, undefined);
    result[table] = value;
  }
  return result;
};
const registryPath = path.join(process.env.APPDATA, m.appId, 'library-folder-connections-v1.json');
const registry = () => read(registryPath);
async function pick() {
  const picker = promisify(execFile)('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File',
    'scripts/appearance-native-picker.ps1', '-Manifest', manifest, '-File', root, '-Folder'], { windowsHide: true, timeout: 45000 });
  void picker.catch(() => {});
  await connect.click();
  await picker;
  await library.getByText('正在处理本地连接…').waitFor({ state: 'hidden' });
}

// Observe real UI requests without replacing IPC or issuing a new browser scope.
const sent = [];
page.on('request', request => {
  const command = new URL(request.url()).pathname.slice(1);
  if (['library_folder_page', 'open_external_markdown'].includes(command)) sent.push({ command, ...request.postDataJSON() });
});
try {
  await page.setViewportSize({ width: 1280, height: 900 });
  await connect.waitFor();
  if (phase === 'connect') {
    const projectId = await createLibraryProject(page);
    await library.locator('button[aria-disabled=false]').first().waitFor();
    fs.mkdirSync(root);
    fs.writeFileSync(path.join(root, 'Original.md'), originalSource, { flag: 'wx' });
    await pick();
    await roots.press('ArrowRight');
    await original.waitFor();
    await original.press('Enter');
    const dialog = page.getByRole('dialog', { name: '外部 Markdown 预检' });
    await dialog.waitFor();
    await button('取消', dialog).click();
    await dialog.waitFor({ state: 'hidden' });
    const oldEntry = sent.find(req => req.command === 'open_external_markdown')?.entry;
    assert.ok(oldEntry?.token && oldEntry.rootId && oldEntry.entryId);
    save(fixture, { projectId, oldEntry, project: await snapshot(), registry: registry() });
    checks.push('old connection browses and reviews original; confirmation cancelled');
    await shot('before-close');
  } else {
    const { projectId, oldEntry, project, registry: expectedRegistry } = read(fixture);
    assert.equal(await page.getByRole('combobox', { name: '当前项目' }).inputValue(), projectId);
    if (phase === 'invalid-restart') {
      await roots.waitFor();
      const changed = '目录身份已变化，请重新选择';
      await library.getByText(changed, { exact: true }).waitFor();
      assert.deepEqual(registry(), expectedRegistry);
      await shot('invalid-root-on-restart');
      await roots.press('ArrowRight');
      await library.getByRole('alert').filter({ hasText: changed }).waitFor();
      await button('重试目录').press('Enter');
      await library.getByRole('alert').filter({ hasText: changed }).waitFor();
      assert.equal(await original.count() + await copyMore.count() + await library.getByText('Replacement only.md', { exact: true }).count(), 0);
      const currentPage = sent.find(req => req.command === 'library_folder_page');
      assert.equal(currentPage.rootId, oldEntry.rootId);
      assert.notEqual(currentPage.token, oldEntry.token);
      for (const entry of [oldEntry, { ...oldEntry, token: currentPage.token }]) {
        assert.match((await invoke('open_external_markdown', { id: randomUUID(), offerId: null, entry })).error, /失效|不可用|变化|不存在/);
        assert.match((await invoke('library_folder_preflight_copy', { entry, projectId, folderId: null, operationId: randomUUID() })).error, /失效|不可用|变化|不存在/);
      }
      assert.deepEqual(await snapshot(), project);
      checks.push('same path replacement visibly invalid; expand, retry and both stale handoffs rejected');
      await shot('invalid-branch-retry');
      await pick();
      await roots.nth(1).waitFor();
      assert.equal(await roots.count(), 2);
      await roots.nth(1).press('ArrowRight');
      await library.getByText('Replacement only.md', { exact: true }).waitFor();
      assert.equal(await original.count(), 1);
      checks.push('explicit picker creates a new authorized connection without rebinding the old one');
      await shot('explicit-reconnect');
      const unlink = button('断开连接：Synthetic restart materials');
      for (const count of [2, 1]) {
        await library.locator('button[aria-disabled=false]').first().waitFor();
        assert.equal(await unlink.count(), count);
        await unlink.first().press('Enter');
        await unlink.nth(count - 1).waitFor({ state: 'detached' });
        await library.getByText('正在处理本地连接…').waitFor({ state: 'hidden' });
        assert.equal(await connect.evaluate(el => el === document.activeElement), true);
      }
      assert.equal(await original.count() + await copyMore.count(), 0);
      checks.push('both connections can be disconnected; file actions disappear and focus returns');
      await shot('after-disconnect');
    } else {
      assert.equal(phase, 'disconnected-restart');
      assert.equal(await roots.count() + await original.count() + await copyMore.count(), 0);
      checks.push('disconnect survives normal close and restart');
      await shot('after-disconnect-restart');
    }
    assert.deepEqual(await snapshot(), project);
    const { oldSha, newSha, replacementOnlySha } = read(path.join(m.out, 'offline-replacement.json'));
    assert.equal(sha(path.join(retired, 'Original.md')), oldSha);
    assert.equal(sha(path.join(root, 'Original.md')), newSha);
    assert.equal(sha(path.join(root, 'Replacement only.md')), replacementOnlySha);
    assert.deepEqual(fs.readdirSync(retired), ['Original.md']);
    assert.deepEqual(fs.readdirSync(root).sort(), ['Original.md', 'Replacement only.md']);
    checks.push('project tables and both directory contents unchanged');
  }
  assert.deepEqual(errors, []);
  console.log(`Passed ${phase}: ${checks.join('; ')}; no console errors.`);
} catch (error) {
  await shot(`failure-${phase}`).catch(() => {});
  throw error;
} finally {
  save(path.join(m.out, `${phase}-checks.json`), { checks, errors });
  await browser.close();
}
