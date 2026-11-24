import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { glassDesktopContext } from './glass-desktop-context.mjs';
import { selectMarkdownDisplay } from './select-markdown-display.mjs';
import { waitForSavedMarkdown } from './wait-for-saved-markdown.mjs';

const { m, page, browser } = await glassDesktopContext(process.argv[2]);
const invoke = (command, args = {}) => page.evaluate(({ command, args }) => window.__TAURI_INTERNALS__.invoke(command, args), { command, args });
const list = async () => (await invoke('list_draft_checkpoints')).records;
const notes = () => invoke('plugin:sql|select', { db: 'sqlite:mosaicmind.db', query: 'SELECT * FROM notes', values: [] });
const shot = name => page.screenshot({ path: path.join(m.out, `${name}.png`) });
const body = 'Saved after recovering checkpoint capacity';
const runtimeErrors = [];
page.on('pageerror', error => runtimeErrors.push(error.message));
page.on('console', message => { if (message.type() === 'error') runtimeErrors.push(message.text()); });

try {
  const environment = await invoke('draft_recovery_environment');
  assert.equal(environment.journalDirectory.toLowerCase(), path.join(process.env.APPDATA, m.appId, 'drafts-v1').toLowerCase());
  if (process.argv[3] === 'restart') {
    assert.equal((await list()).length, 2, 'normal close must not create a clean checkpoint');
    assert.ok(await waitForSavedMarkdown(page, body));
    if (!(await page.locator('.cm-content').count())) await page.locator('.note-list-item').first().click();
    await selectMarkdownDisplay(page, '源码');
    assert.equal(await page.locator('textarea.markdown-native-input').inputValue(), body);
    await shot('restart');
  } else {
    await page.getByRole('button', { name: '设置', exact: true }).waitFor();
    assert.equal((await list()).length, 0);
    const initial = await notes();
    if (!initial.length) await page.getByRole('button', { name: '新建笔记', exact: true }).first().click();
    else {
      assert.equal(initial.length, 1);
      assert.equal(JSON.parse(initial[0].content_json).source, '');
      if (!(await page.locator('.cm-content').count())) await page.locator('.note-list-item').first().click();
    }
    await selectMarkdownDisplay(page, '源码');
    await page.getByRole('button', { name: '设置', exact: true }).click();
    const settings = page.getByRole('dialog', { name: '工作台设置' });
    await settings.locator('select:has(option[value="compatible"])').selectOption('compatible');
    await page.keyboard.press('Escape');
    await settings.waitFor({ state: 'hidden' });
    const rows = await notes();
    assert.equal(rows.length, 1);
    const note = rows[0];
    const draft = { title: note.title, content: JSON.parse(note.content_json) };
    const legacy = { schemaVersion: 1, sessionId: '', noteId: note.id, createdAt: note.created_at,
      projectId: null, baseRevision: note.revision, generation: 1, localVersion: 0, committedVersion: 0,
      draft, pending: null, updatedAt: Date.now(), ignored: false, supersedes: null };
    const dirty = { ...legacy, sessionId: randomUUID(), localVersion: 1, draft: { ...draft, content: { ...draft.content, source: 'Retain this unsaved draft' } } };
    const pending = { ...dirty, sessionId: randomUUID(), pending: { id: dirty.noteId, draft: dirty.draft, revision: dirty.baseRevision, version: 1, operationId: randomUUID() } };
    for (const record of [dirty, pending, ...Array.from({ length: 62 }, () => ({ ...legacy, sessionId: randomUUID() }))]) {
      await invoke('write_draft_checkpoint', { record });
    }
    assert.equal((await list()).length, 64);
    const input = page.locator('textarea.markdown-native-input');
    await input.fill(body);
    await page.getByRole('alert').filter({ hasText: '草稿检查点未确认' }).waitFor();
    assert.equal(await input.inputValue(), body);
    await shot('capacity-error');
    await page.getByRole('button', { name: /^恢复草稿（/u }).click();
    await page.getByRole('dialog', { name: '崩溃草稿恢复' }).locator('[data-recovery-session]').nth(1).waitFor();
    assert.deepEqual((await list()).sort((a, b) => a.sessionId.localeCompare(b.sessionId)), [dirty, pending].sort((a, b) => a.sessionId.localeCompare(b.sessionId)));
    await shot('protected-recovery-entries');
    await page.getByRole('button', { name: '关闭恢复记录', exact: true }).click();
    await page.getByRole('alert').getByRole('button', { name: '重试', exact: true }).click();
    assert.equal(await waitForSavedMarkdown(page, body), note.id);
    await page.getByRole('alert').filter({ hasText: '草稿检查点未确认' }).waitFor({ state: 'hidden' });
    assert.equal((await list()).length, 2);
    await shot('saved-on-retry');
  }
  assert.deepEqual(runtimeErrors, []);
  console.log(`Checkpoint capacity: ${process.argv[3]} passed`);
} finally { await browser.close(); }
