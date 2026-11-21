import assert from 'node:assert/strict';
import { draftOnly, historyFallbackBefore, historyFallbackAfter } from './cherry-history-fixture.mjs';

export async function checkHistoryLineDiff({ page, address, screenshot, observations }) {
  const open = page.getByRole('button', { name: '历史版本', exact: true });
  const dialog = page.getByRole('dialog', { name: '文档历史版本' });
  const diff = dialog.getByLabel('精确源码差异');
  const rows = dialog.getByRole('region', { name: '差异行' });
  const compareDraft = dialog.getByRole('button', { name: '与可见草稿比较' });
  const compareSaved = dialog.getByRole('button', { name: '与当前已保存比较' });
  const disclosure = diff.getByText('核对精确字符差异', { exact: true });
  const changedRows = () => rows.locator('[data-history-line="add"], [data-history-line="remove"]').allTextContents();
  const snapshot = () => page.evaluate(() => window.editorAcceptance.snapshot());
  async function load(query = '') {
    await page.goto(address + 'mosaic.html' + query, { waitUntil: 'domcontentloaded', timeout: 35_000 });
    await open.click();
    await dialog.getByRole('button', { name: /r1 · 历史标题/u }).click();
  }
  await page.setViewportSize({ width: 1200, height: 950 });
  await load();
  const initial = await snapshot();
  await compareDraft.click();
  assert.deepEqual(await changedRows(), ['删除：− 第一处：旧标题', '新增：+ 第一处：新标题', '删除：− 第二处：旧说明', '新增：+ 第二处：新说明']);
  assert.equal(await rows.getByText('上下文行 05').count(), 1);
  assert.match(await diff.textContent(), /方向：选定历史 → 可见草稿/u);
  assert.match(await diff.getByRole('status').textContent(), /新增 2 行，删除 2 行/u);
  assert.deepEqual(await snapshot(), initial);
  await rows.scrollIntoViewIfNeeded();
  await screenshot('05-mosaic-two-sparse-edits');
  observations.push({ name: 'MosaicMind shows two separately signed replacements, exact totals, preserved context and unchanged draft' });

  const pinned = await rows.textContent();
  await page.evaluate(() => window.editorAcceptance.bumpDraft());
  await dialog.getByText(/当前已变化，可重新捕获/u).waitFor();
  assert.equal(await rows.textContent(), pinned);
  await screenshot('06-mosaic-pinned-draft');
  await compareDraft.click();
  assert.ok((await changedRows()).some(text => text.includes(draftOnly)));
  await compareSaved.click();
  assert.equal(await rows.textContent(), pinned);
  assert.match(await diff.textContent(), /方向：选定历史 → 当前已保存 r2/u);
  assert.equal((await snapshot()).revision, initial.revision);
  assert.equal((await snapshot()).source, initial.source + '\n' + draftOnly);
  observations.push({ name: 'draft snapshots stay pinned until recapture; the saved revision is distinct and untouched' });

  await compareDraft.focus();
  await page.keyboard.press('Tab');
  assert.ok(await rows.evaluate(node => document.activeElement === node));
  await page.keyboard.press('Tab');
  assert.ok(await disclosure.evaluate(node => document.activeElement === node));
  await page.keyboard.press('Enter');
  await diff.locator('pre').last().waitFor();
  assert.equal(await diff.locator('pre').count(), 2);
  await screenshot('07-mosaic-exact-disclosure');
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'hidden' });
  assert.ok(await open.evaluate(node => document.activeElement === node));
  observations.push({ name: 'Tab reaches the scroll pane and exact detail; Enter opens raw entries, Esc restores focus to History' });

  await load('?fixture=long');
  await compareSaved.click();
  assert.equal(await rows.getByText('… 省略 4998 行未改内容').count(), 1);
  assert.deepEqual((await changedRows()).map(text => text.replace(/无末尾换行$/u, '')), ['删除：− 上下文 5002', '新增：+ 末行被改动']);
  assert.match(await diff.getByRole('status').textContent(), /新增 1 行，删除 1 行/u);
  await rows.scrollIntoViewIfNeeded();
  await screenshot('08-mosaic-long-tail-edit');
  observations.push({ name: 'the 5002nd-line modification remains visible; only unchanged context is omitted' });

  await load('?fixture=over');
  await compareSaved.click();
  await diff.getByRole('status').filter({ hasText: '已切换为连续精确差异' }).waitFor();
  assert.equal(await rows.count(), 0);
  const slices = await diff.locator('pre').allTextContents();
  const limit = historyFallbackBefore.length - '内容\n'.length;
  assert.equal(JSON.parse(slices[0]), historyFallbackBefore.slice(0, limit));
  assert.equal(JSON.parse(slices[1]), historyFallbackAfter.slice(0, limit));
  await diff.getByRole('status').scrollIntoViewIfNeeded();
  await screenshot('09-mosaic-budget-fallback');
  observations.push({ name: 'over edit budget visibly falls back to the exact old/new slices without partial summary' });

  await page.setViewportSize({ width: 560, height: 720 });
  await load('?fixture=eol&theme=dark');
  await compareSaved.click();
  assert.match(await rows.textContent(), /CRLF/u);
  assert.match(await rows.textContent(), /第二行CR/u);
  assert.match(await rows.textContent(), /无末尾换行/u);
  assert.ok(await rows.evaluate(node => node.getBoundingClientRect().right <= innerWidth && node.scrollWidth <= node.clientWidth + 1));
  await rows.focus();
  await screenshot('10-mosaic-dark-narrow-eol');
  await page.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' });
  await screenshot('11-mosaic-forced-colors');
  await disclosure.click();
  assert.match(await diff.locator('pre').first().textContent(), /\\uFEFF首行  \\r\\n第二行\\r末行/u);
  observations.push({ name: 'narrow dark and high contrast keep signs and focus; CRLF, CR, missing EOL and exact BOM/spaces are distinguishable' });

  await page.emulateMedia({ forcedColors: 'none', reducedMotion: 'no-preference' });
  await load('?fixture=same');
  await compareSaved.click();
  assert.match(await diff.textContent(), /正文源码完全相同/u);
  assert.match(await diff.textContent(), /标题："历史标题" → "当前标题"/u);
  assert.match(await diff.textContent(), /"bom":true.*→.*"bom":false/u);
  assert.equal(await rows.count(), 0);
  await load('?fixture=invalid');
  await compareSaved.click();
  await dialog.getByText(/跨格式、旧 TipTap 或损坏记录/u).waitFor();
  assert.equal(await rows.count(), 0);
  observations.push({ name: 'identical raw code retains metadata comparison; invalid history is never normalized or compared' });
}
