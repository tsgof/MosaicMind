import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { waitForSavedMarkdown } from './wait-for-saved-markdown.mjs';

export const initialMarkdown = '\ufeff# Synthetic original\r\n\r\nTail  \r\n';
export const finalMarkdown = '# Synthetic replacement\r\n';
export const libraryProject = 'Synthetic library project';
const folderName = 'Synthetic copy destination';
const activeName = 'Synthetic active document';
const newProject = 'Synthetic other project';
const draftText = '# Keep this original draft\n';
const sql = (page, query, values = []) => page.evaluate(({ query, values }) => window.__TAURI_INTERNALS__.invoke('plugin:sql|select', {
  db: 'sqlite:mosaicmind.db', query, values,
}), { query, values });

export async function createLibraryProject(page, name = libraryProject) {
  const select = page.getByRole('combobox', { name: '当前项目' });
  await select.selectOption('__create');
  const dialog = page.getByRole('dialog', { name: '新建项目' });
  await dialog.getByRole('textbox', { name: '项目名称' }).fill(name);
  await dialog.getByRole('button', { name: '创建项目', exact: true }).click();
  await dialog.waitFor({ state: 'hidden' });
  await page.waitForFunction(label => document.querySelector('.project-switch')?.selectedOptions[0]?.textContent.trim() === label, name);
  return select.inputValue();
}

// Delay delivery of a real native response, not the file read. Keep its opaque args for negative IPC probes.
async function delayReply(page, command) {
  await page.evaluate(command => {
    const fetchNative = window.fetch;
    window.__folderAudit = { fetchNative };
    window.fetch = async function (url, options) {
      const response = await fetchNative(url, options);
      if (new URL(url, location.href).pathname !== `/${command}`) return response;
      const args = JSON.parse(options.body);
      if (!args.entry) return response;
      window.__folderAudit.args = args;
      window.__folderAudit.response = await response.clone().json();
      await new Promise(resolve => { window.__folderAudit.resume = resolve; });
      return response;
    };
  }, command);
}

export async function checkFolderHandoffs({ page, m, note, library, rootButton, connect, projectId, shot }) {
  const checks = [];
  const check = (name, actual) => { assert.ok(actual, name); checks.push(name); };
  const button = (name, parent = page) => parent.getByRole('button', { name, exact: true });
  const original = button('打开原件：Original.md', library);
  const more = button('更多文件操作：Original.md', library);
  const originalDialog = page.getByRole('dialog', { name: '外部 Markdown 预检' });
  const copyDialog = page.getByRole('dialog', { name: '导入为项目副本' });
  const originalBody = page.getByRole('textbox', { name: '外部 Markdown 正文' });
  const status = page.locator('.external-markdown-dialog [role="status"]');
  const select = page.getByRole('combobox', { name: '当前项目' });
  const filter = page.getByRole('combobox', { name: '文件夹筛选' });
  const originals = async () => (await sql(page, 'SELECT n.id,n.project_id,n.content_json,o.folder_id FROM notes n JOIN note_organization o ON n.id=o.note_id WHERE n.title=$1', ['Original']));
  const count = async () => (await sql(page, 'SELECT count(*) AS n FROM notes'))[0].n;
  const disk = () => fs.readFileSync(note, 'utf8');
  const previewCopy = async () => {
    await more.press('Enter');
    const action = button('导入为项目副本…', library);
    await action.waitFor();
    assert.equal(await action.evaluate(el => el === document.activeElement), true);
    await action.press('Enter');
  };
  try {
    await original.press('Enter');
    await originalDialog.waitFor();
    check('original preview shows real source and exact file path without writing a note', (await originalDialog.innerText()).includes(note) && await count() === 0);
    await shot('file-original-preflight');
    await button('取消', originalDialog).click();
    await originalDialog.waitFor({ state: 'hidden' });
    check('cancel original: focus restored, zero notes, exact original bytes', disk() === initialMarkdown && await count() === 0 && await original.evaluate(el => el === document.activeElement));

    await original.click();
    await button('确认编辑原文件', originalDialog).click();
    await originalBody.waitFor();
    const saved = initialMarkdown.replace('Synthetic original', 'Saved from sidebar');
    await originalBody.fill(saved.replace(/^\ufeff/u, '').replaceAll('\r\n', '\n'));
    await page.waitForTimeout(900);
    check('confirmed draft/checkpoint does not write the original', disk() === initialMarkdown && await count() === 0);
    await originalBody.press('Control+s');
    await status.filter({ hasText: '已写回并核对' }).waitFor();
    check('explicit save preserves BOM, CRLF and trailing space without a note', disk() === saved && await count() === 0);
    await shot('file-original-saved');

    // Replace identity, not just bytes. Keep the retired file in the synthetic evidence directory.
    fs.renameSync(note, path.join(m.out, 'retired-original.md'));
    fs.writeFileSync(note, saved);
    await originalBody.fill(draftText);
    await button('保存原文件').click();
    await status.filter({ hasText: '未覆盖' }).waitFor();
    check('same-byte replacement is refused and the draft stays in its original session', disk() === saved && (await originalBody.textContent()).includes(draftText.trim()) && await count() === 0);
    await shot('file-original-replacement');
    await button('关闭并保留恢复草稿').click();
    await originalBody.waitFor({ state: 'detached' });
    await original.click();
    await library.getByRole('alert').filter({ hasText: '已被替换' }).waitFor();
    await button('刷新连接', library).click();
    await rootButton.press('ArrowRight');
    await button('Research', library).press('ArrowRight');
    await original.waitFor();

    await button('新建文件夹').click();
    await page.getByRole('textbox', { name: '文件夹名称' }).fill(folderName);
    await button('保存文件夹').click();
    const [folderId] = await filter.selectOption({ label: folderName });
    await previewCopy();
    await copyDialog.waitFor();
    check('copy preview states disk source and fixed project/folder', (await copyDialog.innerText()).includes(`${libraryProject} / ${folderName}`) && (await copyDialog.innerText()).includes(path.dirname(note)));
    await button('取消本批', copyDialog).click();
    await copyDialog.waitFor({ state: 'hidden' });
    check('cancel copy: zero notes and unchanged original', await count() === 0 && disk() === saved);
    await button('新建笔记', page.locator('#workspace-navigation')).click();
    const body = page.getByRole('textbox', { name: '笔记正文', exact: true });
    await body.click();
    await page.keyboard.insertText(activeName);
    await body.press('Control+s');
    await waitForSavedMarkdown(page, activeName);
    const activeEditor = await body.elementHandle();
    const editorSnapshot = el => ({ connected: el.isConnected, source: el.cmTile?.root.view.state.doc.toString() ?? el.value ?? el.innerText });
    const activeBefore = await activeEditor.evaluate(editorSnapshot);
    const activeTab = page.locator('.document-tab [role="tab"][aria-selected="true"]');
    const selectedBefore = await activeTab.getAttribute('data-tab-id');
    await previewCopy();
    await copyDialog.waitFor();
    await shot('file-copy-preflight');
    fs.writeFileSync(note, finalMarkdown); // In-place content change: import the reviewed snapshot, not a new read.
    await button('确认导入为项目副本', copyDialog).click();
    const openCopy = button('打开项目副本 Original.md', copyDialog);
    await openCopy.waitFor();
    const [record] = await originals();
    const content = JSON.parse(record.content_json);
    check('commit uses the fixed project, folder, and exact preflight snapshot', record.project_id === projectId && record.folder_id === folderId && content.source === saved.slice(1) && content.textFormat.bom && content.textFormat.eol === 'crlf');
    assert.deepEqual(await activeEditor.evaluate(editorSnapshot), activeBefore, 'the original editor node and document must survive the copy commit');
    assert.equal(activeBefore.source, activeName);
    assert.equal(await activeTab.getAttribute('data-tab-id'), selectedBefore);
    check('commit does not navigate or change the original disk bytes', disk() === finalMarkdown);
    await shot('file-copy-result');
    await openCopy.click();
    await copyDialog.waitFor({ state: 'hidden' });
    await body.press('Control+End');
    await page.keyboard.insertText('Copy-only edit');
    await body.press('Control+s');
    await waitForSavedMarkdown(page, content.source + 'Copy-only edit');
    check('saving the project copy never writes the original', disk() === finalMarkdown);
    // Close the successful result using the existing task entry before starting another review.
    await page.locator('[data-file-trigger]').click();
    await page.getByRole('menuitem', { name: '从磁盘导入', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Markdown 文档…', exact: true }).click();
    await button('关闭结果', copyDialog).click();
    await copyDialog.waitFor({ state: 'hidden' });

    const sid = execFileSync('powershell', ['-NoProfile', '-Command', '[Security.Principal.WindowsIdentity]::GetCurrent().User.Value'], { encoding: 'utf8' }).trim();
    assert.match(sid, /^S-1-\d+(?:-\d+)+$/u);
    execFileSync('icacls', [note, '/deny', `*${sid}:(R)`]);
    try {
      assert.throws(disk, error => ['EACCES', 'EPERM'].includes(error.code), 'the audit process must also be denied reading this synthetic fixture');
      await original.click();
      const denied = /无权限|无权访问|无法解析所选文件/;
      await library.getByRole('alert').filter({ hasText: denied }).waitFor();
      check('real Windows ACL denial opens no original and creates no note', !await originalDialog.count() && await count() === 2);
      await shot('file-permission-denied');
      await previewCopy();
      await copyDialog.getByRole('alert').filter({ hasText: denied }).waitFor();
      check('real Windows ACL denial cannot expose or commit a copy snapshot', !await button('确认导入为项目副本', copyDialog).count() && await count() === 2);
      await button('关闭结果', copyDialog).click();
    } finally { execFileSync('icacls', [note, '/remove:d', `*${sid}`]); }
    assert.equal(disk(), finalMarkdown);

    await delayReply(page, 'library_folder_preflight_copy');
    await previewCopy();
    await page.waitForFunction(() => !!window.__folderAudit?.resume);
    await createLibraryProject(page, newProject);
    await connect.waitFor();
    const stale = await page.evaluate(async () => {
      const { fetchNative, args, resume } = window.__folderAudit;
      const ipc = window.__TAURI_INTERNALS__;
      window.fetch = fetchNative;
      const { operationId, projectId, folderId, entry } = args;
      const source = '# Synthetic replacement\r\n';
      const request = JSON.stringify({ kind: 'import', id: operationId, projectId, folderId, title: 'Old project', text: source,
        content: JSON.stringify({ format: 'markdown', schemaVersion: 1, source, textFormat: { encoding: 'utf-8', bom: false, eol: 'crlf' } }) });
      let readRejected = false, commitRejected = false;
      try { await ipc.invoke('library_folder_preflight_copy', args); } catch { readRejected = true; }
      try { await ipc.invoke('library_folder_commit_copy', { token: entry.token, operationId, request }); } catch { commitRejected = true; }
      resume();
      return readRejected && commitRejected;
    });
    await library.getByText('正在预检 Markdown…').waitFor({ state: 'hidden' });
    check('old native token rejected and delayed response does not backfill after switching projects', stale && !await copyDialog.count() && !await rootButton.count() && await count() === 2);
    await shot('file-late-project-response');
    await select.selectOption(projectId);
    await rootButton.waitFor();
    check('the original bytes still match the synthetic replacement', disk() === finalMarkdown);
    console.log(`${checks.length} sidebar file handoff assertions passed`);
  } finally {
    await page.evaluate(() => {
      if (!window.__folderAudit) return;
      const { fetchNative, resume } = window.__folderAudit;
      window.fetch = fetchNative;
      resume?.();
      delete window.__folderAudit;
    }).catch(() => undefined);
    fs.writeFileSync(path.join(m.out, 'file-handoff-checks.json'), JSON.stringify(checks, null, 2));
  }
}

export async function checkDisconnectWhileOpening({ page, m, note, library, rootButton, connect, shot }) {
  const button = (name, parent = library) => parent.getByRole('button', { name, exact: true });
  await rootButton.press('ArrowRight');
  await button('Research').press('ArrowRight');
  await delayReply(page, 'open_external_markdown');
  await button('打开原件：Original.md').click();
  await page.waitForFunction(() => !!window.__folderAudit?.resume);
  await button('断开连接：Synthetic materials').click();
  await rootButton.waitFor({ state: 'detached' });
  assert.equal(await connect.evaluate(el => el === document.activeElement), true);
  const { rejected, recovered } = await page.evaluate(async expected => {
    const { fetchNative, args, resume, response } = window.__folderAudit;
    window.fetch = fetchNative;
    let rejected = false;
    try { await window.__TAURI_INTERNALS__.invoke('confirm_external_markdown', { id: args.id }); } catch { rejected = true; }
    resume();
    return { rejected, recovered: response.draft.includes(expected.trim()) && response.conflict === true };
  }, draftText);
  await library.getByText('正在预检 Markdown…').waitFor({ state: 'hidden' });
  assert.ok(rejected, 'native original confirmation refuses a disconnected root');
  assert.ok(recovered, 'private original draft survives restart independently of the connection');
  assert.equal(await page.getByRole('dialog', { name: '外部 Markdown 预检' }).count(), 0);
  assert.equal(fs.readFileSync(note, 'utf8'), finalMarkdown);
  const [{ n }] = await sql(page, 'SELECT count(*) AS n FROM notes');
  assert.equal(n, 2);
  await shot('file-late-disconnect-response');
  fs.writeFileSync(path.join(m.out, 'file-disconnect-checks.json'), JSON.stringify({ nativeConfirmRejected: rejected, recovered, noLateDialog: true, notes: n, originalBytesUnchanged: true }, null, 2));
}
