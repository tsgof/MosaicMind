import assert from 'node:assert/strict';
import { typewriterFixture as fixture } from './cherry-typewriter-fixture.mjs';
import { selectMarkdownDisplay } from './select-markdown-display.mjs';
import { waitForSavedMarkdown } from './wait-for-saved-markdown.mjs';

export async function checkNativeTypewriter(page, { restart, check, shot }) {
  const button = name => page.getByRole('button', { name, exact: true });
  const source = page.locator('textarea.markdown-native-input');
  const active = page.locator('.markdown-source[data-markdown-typewriter]');
  const appearance = button('页面与阅读');
  const toggle = page.getByRole('checkbox', { name: '打字机模式' });
  if (!(await page.locator('.cm-editor').count())) {
    if (restart) {
      const note = page.locator('.note-list-item');
      if (!(await note.first().isVisible()) && await button('显示导航').isVisible()) await button('显示导航').click();
      await note.first().waitFor();
      assert.equal(await note.count(), 1);
      await note.first().click();
    } else await page.locator('.view-empty').getByRole('button', { name: '新建笔记', exact: true }).click();
  }
  if (await button('隐藏导航').isVisible()) await button('隐藏导航').click();
  await selectMarkdownDisplay(page, '源码');
  await appearance.click();
  check(restart ? 'restart loads the checked personal typewriter preference' : 'typewriter is initially unchecked',
    await toggle.isChecked() === restart);
  if (!restart) await page.getByRole('combobox', { name: '正文输入方式' }).selectOption('compatible');
  await appearance.click();
  await source.waitFor();
  if (!restart) {
    await source.fill(fixture);
    await waitForSavedMarkdown(page, fixture);
    await source.press('Control+Home');
    await appearance.click(); await toggle.check(); await appearance.click();
  }
  await active.waitFor();
  const saved = () => page.evaluate(async () => {
    const rows = await window.__TAURI_INTERNALS__.invoke('plugin:sql|select', { db: 'sqlite:mosaicmind.db',
      query: 'SELECT revision, content_json FROM notes WHERE deleted_at IS NULL', values: [] });
    assertSingle(rows);
    return rows[0];
    function assertSingle(items) { if (items.length !== 1) throw Error('Expected exactly one synthetic note'); }
  });
  const before = await saved();
  const visibleCaret = () => source.evaluate(node => {
    const doc = node.ownerDocument, mirror = doc.createElement('div'), style = getComputedStyle(node);
    for (const property of ['font', 'line-height', 'padding', 'box-sizing', 'tab-size', 'overflow-wrap', 'word-break', 'white-space', 'letter-spacing'])
      mirror.style.setProperty(property, style.getPropertyValue(property));
    Object.assign(mirror.style, { position: 'fixed', visibility: 'hidden', width: `${node.clientWidth}px` });
    const marker = doc.createElement('span'); marker.textContent = '\u200b';
    mirror.append(doc.createTextNode(node.value.slice(0, node.selectionEnd)), marker);
    doc.body.append(mirror);
    const y = (marker.getBoundingClientRect().top + marker.getBoundingClientRect().height / 2 - mirror.getBoundingClientRect().top - node.scrollTop) / node.clientHeight;
    mirror.remove();
    return y;
  });
  await source.press('Control+Home');
  for (let i = 0; i < 12 && Math.abs(await visibleCaret() - .4) > .03; i++) await new Promise(r => setTimeout(r, 35));
  check('real WebView2 native textarea anchors the first visual row', Math.abs(await visibleCaret() - .4) < .03);
  await shot(restart ? 'typewriter-restart' : 'typewriter-native-first');
  if (!restart) {
    await source.press('Control+End');
    for (let i = 0; i < 12 && Math.abs(await visibleCaret() - .4) > .03; i++) await new Promise(r => setTimeout(r, 35));
    check('last row reaches 40% without moving the actual caret', Math.abs(await visibleCaret() - .4) < .03 &&
      await source.evaluate(node => node.selectionStart === node.value.length));
    await shot('typewriter-native-last');
    await selectMarkdownDisplay(page, '阅读预览');
    check('reading does not own a typewriter viewport', await active.count() === 0);
    await button('继续写作').click();
    await active.waitFor();
  }
  check('source and SQLite revision are unchanged by the setting and viewport operations',
    await source.inputValue() === fixture && JSON.parse(before.content_json).source === fixture &&
    JSON.stringify(await saved()) === JSON.stringify(before));
}
