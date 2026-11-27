import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileCommand } from './workbench-menu.mjs';
import { waitForSavedMarkdown } from './wait-for-saved-markdown.mjs';

const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const text = body => body.evaluate(el => el.cmTile.root.view.state.doc.toString());
const uuid = '[a-f0-9-]{36}';
const posterRef = new RegExp(` poster=mosaicmind-resource:(${uuid})`, 'u');

async function loadNote(page, noteId) {
  return page.evaluate(async id => {
    const rows = await window.__TAURI_INTERNALS__.invoke('plugin:sql|select', {
      db: 'sqlite:mosaicmind.db', query: 'SELECT content_json FROM notes WHERE id=? AND deleted_at IS NULL', values: [id],
    });
    return rows.length ? JSON.parse(rows[0].content_json).source : null;
  }, noteId);
}

export async function checkVideoCoverPortability({ page, m, body, button, shot, check }) {
  const select = (label, group) => fileCommand(expr => page.evaluate(expr), expr => page.waitForFunction(expr), label, group);
  const fixture = (name, value) => fs.writeFileSync(path.join(m.out, `${name}.json`), JSON.stringify(value));
  const source = await text(body);
  const posterId = source.match(posterRef)?.[1];
  assert.ok(posterId, 'The saved fixture must already have a video cover');
  const original = source.split('\n').filter(line => !(line.startsWith('![') && line.includes(`mosaicmind-resource:${posterId}`))).join('\n');
  check('Synthetic active revision references the image only as a video cover', original !== source && original.split(posterId).length === 2);
  await body.evaluate((el, value) => {
    const view = el.cmTile.root.view;
    view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: value } });
  }, original);
  const originalId = await waitForSavedMarkdown(page, original);
  const bundle = path.join(m.out, 'video-cover-bundle');
  fixture('export-pick', bundle);
  await select('文档及资源…', '导出当前文档');
  await page.locator('[data-export-phase="ready"]').waitFor();
  check('Staging does not publish before explicit confirmation', !fs.existsSync(bundle));
  await shot('cover-bundle-staged');
  await button('确认发布导出').click();
  await page.locator('[data-export-phase="published"]').waitFor();
  await shot('cover-bundle-published');
  const report = JSON.parse(fs.readFileSync(path.join(bundle, 'issues.json'), 'utf8'));
  const bundledSource = fs.readFileSync(path.join(bundle, 'document.md'), 'utf8');
  const coverFile = report.files.find(file => file.name.endsWith('.png'));
  const videoFile = report.files.find(file => file.name.endsWith('.mp4'));
  assert.ok(coverFile && videoFile);
  const coverBytes = fs.readFileSync(path.join(m.out, 'poster-0x234766.png'));
  check('Published bundle physically includes the exact cover-only PNG and video bytes', report.complete && !report.issues.length &&
    hash(fs.readFileSync(path.join(bundle, coverFile.name))) === hash(coverBytes) &&
    hash(fs.readFileSync(path.join(bundle, videoFile.name))) === hash(fs.readFileSync(path.join(m.out, '合成视频.mp4'))));
  check('Bundle rewrites both references to relative files without reserializing the body',
    bundledSource.includes(` poster=${encodeURIComponent(coverFile.name)}`) &&
    bundledSource.includes(`](${encodeURIComponent(videoFile.name)} "mosaicmind:media:video/mp4`) && !bundledSource.includes('mosaicmind-resource:'));
  await button('关闭导出结果').click();
  await select('本地备份与恢复…');
  await button('创建本地备份').click();
  await page.locator('[data-backup-phase="complete"]').waitFor();
  const reportedPath = (await page.locator('.backup-output').textContent()).match(/验证：(.+?)\s*。可复制/u)?.[1]?.trim();
  assert.ok(reportedPath);
  const backupPath = fs.realpathSync(reportedPath.replace(/^\\\\\?\\/u, ''));
  const privateBackups = fs.realpathSync(path.join(process.env.APPDATA, m.appId, 'backups-v2'));
  assert.equal(path.dirname(backupPath).toLowerCase(), privateBackups.toLowerCase(), 'Only the isolated app backup directory may be read');
  const bytes = fs.readFileSync(backupPath);
  assert.equal(bytes.subarray(0, 8).toString(), 'MMBK0005');
  const archive = JSON.parse(bytes.subarray(80, 80 + Number(bytes.readBigUInt64BE(8))).toString());
  check('v5 committed snapshot identifies the cover-only resource with an exact title offset',
    archive.targets[`notes:${originalId}`].some(target => target.url === `mosaicmind-resource:${posterId}` &&
      original.slice(target.start, target.end) === target.url) &&
    archive.tables.bindings.some(entry => entry.note_id === originalId && entry.id === posterId && entry.sha256 === hash(coverBytes)));
  await shot('cover-backup-complete');
  await button('结束本次结果').click();
  fixture('backup-pick', backupPath);
  await button('选择备份并预检').click();
  await page.locator('[data-backup-phase="ready"]').waitFor();
  const mapping = JSON.parse(await page.locator('.backup-dialog details pre').first().textContent());
  const copyId = mapping.notes[originalId];
  const mappedPoster = mapping.bindings[`${originalId}:${posterId}`];
  check('Preflight maps a new copy and cover identity without writing the copy', copyId && copyId !== originalId &&
    mappedPoster && mappedPoster !== posterId && await loadNote(page, copyId) === null);
  await shot('cover-restore-preflight');
  await button('确认恢复为副本').click();
  await page.locator('[data-backup-phase="restored"]').waitFor();
  await shot('cover-restore-committed');
  const expected = original.replace(new RegExp(`mosaicmind-resource:(${uuid})`, 'gu'), (_, id) => {
    assert.ok(mapping.bindings[`${originalId}:${id}`]);
    return `mosaicmind-resource:${mapping.bindings[`${originalId}:${id}`]}`;
  });
  check('Restore leaves original unchanged and remaps every resource in the independent copy',
    await loadNote(page, originalId) === original && await loadNote(page, copyId) === expected);
  fixture('restored-cover', { originalId, copyId, original, expected });
  await button('结束本次结果').click();
  await button('返回编辑').click();
}

export async function openRestoredCoverCopy({ page, m, body, check }) {
  const { originalId, copyId, original, expected } = JSON.parse(fs.readFileSync(path.join(m.out, 'restored-cover.json'), 'utf8'));
  check('Normal restart keeps independent original and restored copy', await loadNote(page, originalId) === original && await loadNote(page, copyId) === expected);
  const { openVideoCoverNoteWithSdk } = await import('./check-video-cover-sdk.mjs');
  await openVideoCoverNoteWithSdk(page, m, copyId);
  await body.waitFor();
  check('The restored copy reopens in the editor with the remapped poster', await text(body) === expected);
}
