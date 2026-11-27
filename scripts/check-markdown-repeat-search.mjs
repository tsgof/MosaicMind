import assert from 'node:assert/strict';
import { searchFixture as fixture } from './cherry-workbench-source.mjs';
import { selectMarkdownDisplay } from './select-markdown-display.mjs';

export async function checkRepeatSearch(page, { input, display, check, shot, composition = false, f3 = false }) {
  await selectMarkdownDisplay(page, display);
  const editor = page.locator(input === 'standard' ? '.markdown-source .cm-content' : '.markdown-native-input');
  const search = page.getByRole('search', { name: '当前文档查找替换' });
  const query = search.getByRole('textbox', { name: '查找文本' });
  const next = f3 ? 'F3' : 'Control+KeyG', previous = f3 ? 'Shift+F3' : 'Control+Shift+KeyG';
  const prefix = `${f3 ? 'repeat-f3' : 'repeat'}-${input}-${display === '源码' ? 'source' : 'split'}`;
  const read = () => editor.evaluate(node => {
    const { doc, selection } = node.closest('.cm-editor').querySelector('.cm-content').cmTile.root.view.state;
    return { source: doc.toString(), from: selection.main.from, to: selection.main.to };
  });
  const at = async text => assert.deepEqual(await read(), {
    source: fixture, from: fixture.indexOf(text), to: fixture.indexOf(text) + text.length,
  });
  const close = async () => {
    await query.press('Escape');
    await search.waitFor({ state: 'detached' });
    assert.ok(await editor.evaluate(node => node === document.activeElement));
  };
  const count = total => page.waitForFunction(total =>
    document.querySelector('.cherry-searcher__counter')?.textContent.endsWith(`/${total}`), total);
  await editor.press('Control+Home');
  if (composition) {
    await editor.dispatchEvent('keydown', { key: f3 ? 'F3' : 'g', code: f3 ? 'F3' : 'KeyG', ctrlKey: !f3, isComposing: true, keyCode: 229, bubbles: true, cancelable: true });
    check(`${prefix}: composition key does not open find`, (await search.count()) === 0);
  }
  await editor.press(next);
  await query.waitFor();
  check(`${prefix}: no query opens and focuses the existing panel`,
    await query.evaluate(node => node === document.activeElement) && await page.locator('.cm-search').count() === 0);
  await shot(`${prefix}-fallback`);
  await query.fill('cat-');
  await count(2);
  if (f3) {
    const before = await read();
    await query.press(next);
    assert.deepEqual(await read(), before);
    check(`${prefix}: search field keeps focus and does not move the source match`,
      await query.evaluate(node => node === document.activeElement));
  }
  await close();
  const first = fixture.indexOf('cat-42'), second = fixture.indexOf('cat-7');
  assert.deepEqual(await read(), { source: fixture, from: first, to: first + 4 });
  if (composition) {
    // Folding from the heading keeps the match off-screen until repeat search reveals it.
    await editor.press('Control+Home');
    await page.locator('.cm-foldGutter .cm-gutterElement:not([style*="visibility"]) > [title]').first().click();
    const placeholder = page.locator('.cm-foldPlaceholder');
    await placeholder.waitFor();
    await editor.press(next);
    await placeholder.waitFor({ state: 'detached' });
    check(`${prefix}: repeat search reveals a folded target`, (await read()).from === first);
  }
  await editor.press(next);
  assert.deepEqual(await read(), { source: fixture, from: second, to: second + 4 });
  await editor.press(next);
  assert.deepEqual(await read(), { source: fixture, from: first, to: first + 4 });
  await editor.press(previous);
  assert.deepEqual(await read(), { source: fixture, from: second, to: second + 4 });
  check(`${prefix}: forward and backward wrap without opening a panel`, (await search.count()) === 0);
  await shot(`${prefix}-wrap`);
  await editor.press('Control+f');
  await query.fill('cat-[0-9]+');
  const regex = search.getByRole('button', { name: '正则表达式', exact: true });
  await regex.click();
  await count(2);
  await close();
  await editor.press('Control+Home');
  await editor.press(previous);
  await page.waitForFunction(range => {
    const { from, to } = document.querySelector('.markdown-source .cm-content').cmTile.root.view.state.selection.main;
    return from === range[0] && to === range[1];
  }, [second, second + 5]);
  await at('cat-7');
  check(`${prefix}: closed-panel regex uses the current document without opening a panel`, (await search.count()) === 0);
  await shot(`${prefix}-regex`);
  await editor.press('Control+f');
  await regex.click();
  await query.fill('not a match');
  await count(0);
  await close();
  const noMatch = await read();
  await editor.press(next);
  assert.deepEqual(await read(), noMatch);
  check(`${prefix}: no match preserves the selection and source`, (await search.count()) === 0);
  await editor.press('Control+f');
  await query.fill('');
  await close();
  await editor.press('Control+Home');
  await editor.press('Control+Alt+KeyG');
  const line = page.locator('.cm-goto-line input');
  await line.waitFor();
  await line.press('Escape');
  check(`${prefix}: Alt+G chord remains go to line`, (await search.count()) === 0);
}
