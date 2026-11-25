import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { glassDesktopContext } from './glass-desktop-context.mjs';
import { createLibraryProject } from './local-folder-handoff-cases.mjs';

const { m, page, browser } = await glassDesktopContext(process.argv[2]);
const errors = [], samples = [];
page.on('pageerror', e => errors.push(e.message));
page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
const sql = (mode, query, values = []) => page.evaluate(({ mode, query, values }) => window.__TAURI_INTERNALS__.invoke(`plugin:sql|${mode}`, {
  db: 'sqlite:mosaicmind.db', query, values,
}), { mode, query, values });
const shot = name => page.screenshot({ path: path.join(m.out, `perf-${name}.png`) });
const search = page.getByRole('textbox', { name: '搜索笔记' });
const list = page.getByRole('region', { name: '笔记列表' }).filter({ hasText: '项目文档搜索' });
const rows = list.locator('.note-result');
const folders = [{ id: randomUUID(), name: 'Fixture North' }, { id: randomUUID(), name: 'Fixture South' }];
const count = 1000;
const cases = ['cold deep', 'duplicate title', 'deep body', 'bulk first page', 'bulk next page', 'bulk final page', 'locate old'];
const stats = values => {
  const sorted = values.toSorted((a, b) => a - b);
  const at = q => Number(sorted[Math.ceil(sorted.length * q) - 1].toFixed(2));
  return { n: values.length, min: at(1 / values.length), p50: at(.5), p95: at(.95), max: at(1) };
};
async function timed(label, action, verify, input = false) {
  await page.evaluate((input) => {
    window.__sidebarTiming = { start: null, inputPaint: null };
    document.addEventListener(input ? 'keydown' : 'click', event => {
      const timing = window.__sidebarTiming;
      timing.start = event.timeStamp;
      if (input) requestAnimationFrame(() => requestAnimationFrame(now => { timing.inputPaint = now - timing.start; }));
    }, { capture: true, once: true });
  }, input);
  await action();
  const state = await page.waitForFunction(verify, null, { polling: 'raf' });
  await state.dispose();
  const metric = await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(now => {
    const { start, inputPaint } = window.__sidebarTiming;
    resolve({ renderedMs: now - start, inputPaintMs: inputPaint, start });
  }))));
  assert.ok(metric.start !== null && metric.renderedMs > 0);
  if (input) assert.ok(metric.inputPaintMs > 0);
  samples.push({ label, ...metric });
}
const searchResult = expected => page.waitForFunction(expected => {
  const node = [...document.querySelectorAll('.note-list:not([hidden])')].find(n => n.querySelector('.search-source')?.textContent.includes('项目文档搜索'));
  return node?.getAttribute('aria-busy') === 'false' && node.querySelectorAll('.note-result').length === expected;
}, expected);
async function query(label, term, n) {
  await search.fill(term.slice(0, -1) + 'x');
  await searchResult(0);
  await search.press('Shift+End').catch(() => {});
  await search.press('End');
  await search.press('Shift+ArrowLeft');
  await timed(label, () => search.press(term.at(-1)), () => {
    const node = [...document.querySelectorAll('.note-list:not([hidden])')].find(n => n.querySelector('.search-source')?.textContent.includes('项目文档搜索'));
    return node?.getAttribute('aria-busy') === 'false' && !!node.querySelector('.note-result');
  }, true);
  assert.equal(await rows.count(), n);
}
let fixture;
try {
  await page.setViewportSize({ width: 1280, height: 900 });
  assert.equal((await sql('select', 'SELECT count(*) AS n FROM notes'))[0].n, 0, 'only a fresh synthetic database may be seeded');
  const projectId = await createLibraryProject(page);
  for (const f of folders) await sql('execute', 'INSERT INTO folders(id,project_id,name) VALUES($1,$2,$3)', [f.id, projectId, f.name]);
  const notes = Array.from({ length: count }, (_, i) => {
    const title = i < 2 ? 'Duplicate Alpha' : `Record ${String(i).padStart(4, '0')}`;
    const text = `${'Synthetic prose without a matching marker. '.repeat(78)}${i < 61 ? '\n\nBulk Needle' : ''}${i === 0 ? '\nDeep Match' : ''}\n`;
    return { kind: 'import', id: randomUUID(), projectId, folderId: folders[i % 2].id, title, text,
      content: JSON.stringify({ format: 'markdown', schemaVersion: 1, source: text, textFormat: { encoding: 'utf-8', bom: false, eol: 'lf' } }) };
  });
  // Batch fixture setup through the production import trigger; deterministic timestamps make record 0 the oldest.
  for (let i = 0; i < count; i += 50) {
    const batch = notes.slice(i, i + 50);
    await sql('execute', 'INSERT INTO note_operations(operation_id,request_json) SELECT json_extract(value,\'$.id\'),value FROM json_each($1)', [JSON.stringify(batch)]);
  }
  await sql('execute', `WITH ranked AS MATERIALIZED (SELECT id,row_number() OVER (ORDER BY rowid) AS rank FROM notes WHERE project_id=$1)
    UPDATE notes SET updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','2020-01-01', (SELECT rank FROM ranked WHERE ranked.id=notes.id)||' seconds') WHERE project_id=$1`, [projectId]);
  const [scale] = await sql('select', 'SELECT count(*) AS n,sum(length(plain_text)) AS characters,min(updated_at) AS oldest FROM notes WHERE project_id=$1', [projectId]);
  assert.equal(scale.n, count);
  fixture = { ...scale, projectId, folders, oldId: notes[0].id, notes };
  fs.writeFileSync(path.join(m.out, 'performance-fixture.json'), JSON.stringify(fixture));
  await page.reload();
  await search.waitFor();
  // First unprimed query in the reloaded renderer; the process/file cache is not cleared.
  await page.evaluate(id => { window.__oldNote = id; }, fixture.oldId);
  await search.fill('Deep Matcx');
  await search.press('Shift+ArrowLeft');
  await timed('cold deep', () => search.press('h'), () => {
    const details = document.getElementById('library-hit-' + window.__oldNote);
    return !!details?.getClientRects().length && details.textContent.includes('正文匹配');
  }, true);
  for (let i = 0; i < 12; i++) {
    await query('duplicate title', 'Duplicate Alpha', 2);
    assert.deepEqual((await list.locator('.library-search-details').allTextContents()).sort(), ['Fixture North · 标题匹配', 'Fixture South · 标题匹配']);
    if (!i) await shot('same-title');
    await query('deep body', 'Deep Match', 1);
    assert.equal(await list.locator('.library-search-details').textContent(), 'Fixture North · 正文匹配');
    if (!i) await shot('deep-body');
    await query('bulk first page', 'Bulk Needle', 30);
    const target = list.locator('.note-result', { has: page.locator(`[id="library-hit-${fixture.oldId}"]`) });
    assert.equal(await target.count(), 0);
    const more = list.getByRole('button', { name: '加载更多笔记' });
    for (const [label, expected] of [['bulk next page', 60], ['bulk final page', 61]]) {
      await timed(label, () => more.click(), expected === 60
        ? () => document.querySelectorAll('.note-list:not([hidden]) .library-search-details').length === 60
        : () => document.querySelectorAll('.note-list:not([hidden]) .library-search-details').length === 61);
      assert.equal(await rows.count(), expected);
      assert.equal(await target.count(), expected === 61 ? 1 : 0);
    }
    assert.equal(new Set(await list.locator('.library-search-details').evaluateAll(els => els.map(el => el.id))).size, 61);
    if (!i) await shot('third-page');
    await timed('locate old', () => target.getByRole('button', { name: '定位 Duplicate Alpha' }).click(), () => {
      const active = document.activeElement;
      return active?.textContent.includes('Duplicate Alpha') && !!active.closest('[aria-label="定位目录"]');
    });
    assert.equal(await search.inputValue(), '');
    assert.equal(await page.getByRole('region', { name: '定位目录' }).getByText('Fixture North', { exact: true }).count(), 1);
    if (!i) await shot('old-located');
  }
  assert.deepEqual(errors, []);
} catch (error) {
  await shot('failure').catch(() => {});
  throw error;
} finally {
  const distribution = Object.fromEntries(cases.flatMap(label => {
    const group = samples.filter(row => row.label === label);
    return group.length ? [[label, { renderMs: stats(group.map(row => row.renderedMs)),
      ...(group[0].inputPaintMs === null ? {} : { inputPaintMs: stats(group.map(row => row.inputPaintMs)) }) }]] : [];
  }));
  fs.writeFileSync(path.join(m.out, 'performance-results.json'), JSON.stringify({
    device: { os: os.release(), cpu: os.cpus()[0]?.model, logicalCpus: os.cpus().length, memoryBytes: os.totalmem(), webview: await page.evaluate(() => navigator.userAgent) },
    fixture: fixture && { n: fixture.n, characters: fixture.characters, oldest: fixture.oldest }, distribution, samples, errors,
  }, null, 2));
  console.log(JSON.stringify(distribution));
  await browser.close();
}
