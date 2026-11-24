import { foldFixture } from './cherry-source-fold-fixture.mjs';
import { selectMarkdownDisplay } from './select-markdown-display.mjs';
import { waitForSavedMarkdown } from './wait-for-saved-markdown.mjs';

const blocks = [
  ['```js', 'HIDDEN FENCE needle', 'HIDDEN FENCE needle'],
  ['> Quote start', '> Quote continuation', 'Quote continuation'],
  ['- First item', 'Continued item', 'Continued item'],
  ['| Name | Value |', '| abc | 123 |', 'abc'],
];
const fixture = `${foldFixture}
+++ Supplement
Details reference.[^details]
+++

:::tabs
:: Windows
Windows installation.

:: macOS
Mac reference.[^mac]
:::

[^details]: Details definition.
[^mac]: Mac definition.
`;

export async function checkNativeDisclosures(page, { restart, check, shot }) {
  page.setDefaultTimeout(12_000);
  const button = name => page.getByRole('button', { name, exact: true });
  if (!(await page.locator('.cm-editor').count())) {
    if (restart) {
      const note = page.locator('.note-list-item');
      if (!(await note.first().isVisible()) && await button('显示导航').isVisible()) await button('显示导航').click();
      await note.first().waitFor();
      check('one isolated note is available after restart', await note.count() === 1);
      await note.first().click();
    } else await page.locator('.view-empty').getByRole('button', { name: '新建笔记', exact: true }).click();
  }
  if (await button('隐藏导航').isVisible()) await button('隐藏导航').click();
  const appearance = button('页面与阅读');
  const setInput = async value => {
    await appearance.click();
    await page.getByRole('combobox', { name: '正文输入方式' }).selectOption(value);
    await appearance.click();
  };
  const source = page.locator('.markdown-source');
  const cm = source.locator('.cm-content');
  const textarea = source.locator('textarea.markdown-native-input');
  const placeholder = source.locator('.cm-foldPlaceholder');
  const preview = page.locator('.markdown-preview-body');
  const detail = preview.locator('details').filter({ has: page.getByText('Supplement', { exact: true }) });
  const summary = detail.locator('summary');
  const windows = preview.getByRole('radio', { name: 'Windows' });
  const mac = preview.getByRole('radio', { name: 'macOS' });
  const detailRef = detail.locator('a[data-preview-footnote-label]');
  const tabRef = preview.locator('.cherry-tabs--panel a[data-preview-footnote-label]');
  const raw = () => cm.evaluate(node => node.cmTile.root.view.state.doc.toString());
  const saved = () => page.evaluate(async () => {
    const notes = await window.__TAURI_INTERNALS__.invoke('plugin:sql|select', {
      db: 'sqlite:mosaicmind.db', query: 'SELECT id,revision,content_json FROM notes WHERE deleted_at IS NULL', values: [],
    });
    if (notes.length !== 1) throw new Error(`Expected one synthetic note, got ${notes.length}`);
    return notes[0];
  });
  await selectMarkdownDisplay(page, '源码');
  await cm.waitFor({ state: 'attached' });
  if (restart) {
    check('restart loads the exact persisted Markdown and no folded source blocks',
      await raw() === fixture && await placeholder.count() === 0 && JSON.parse((await saved()).content_json).source === fixture);
    await selectMarkdownDisplay(page, '分栏');
    await windows.waitFor();
    check('restart resets tabs and details to authored defaults', await windows.isChecked() &&
      !await tabRef.isVisible() && !await detailRef.isVisible());
    await shot('disclosures-restart');
    return;
  }

  await setInput('compatible');
  await textarea.fill(fixture);
  await waitForSavedMarkdown(page, fixture);
  const before = await saved();
  const marker = async start => {
    const candidates = source.locator('.cm-foldGutter .cm-gutterElement:not([style*="visibility"]) > [title]');
    const i = await candidates.evaluateAll((nodes, lineStart) => {
      const view = document.querySelector('.markdown-source .cm-content').cmTile.root.view;
      const top = view.documentTop + view.lineBlockAt(lineStart).top;
      return nodes.findIndex(node => Math.abs(node.parentElement.getBoundingClientRect().top - top) < 2);
    }, fixture.indexOf(start));
    if (i < 0) throw new Error(`No source fold marker for ${start}`);
    return candidates.nth(i);
  };
  for (const [kind, mode] of [['standard', '源码'], ['compatible', '分栏']]) {
    await setInput(kind);
    await selectMarkdownDisplay(page, mode);
    const surface = kind === 'standard' ? cm : textarea;
    for (const [index, [start, hidden, rendered]] of blocks.entries()) {
      await surface.press('Control+Home');
      const line = cm.locator('.cm-line').filter({ hasText: hidden });
      await line.waitFor();
      await (await marker(start)).click();
      await placeholder.waitFor();
      await line.waitFor({ state: 'detached' });
      check(`${kind}: hides ${start} only in the source projection`, await raw() === fixture &&
        (mode !== '分栏' || (await preview.textContent()).includes(rendered)));
      if (index === 0) await shot(`disclosures-${kind}-fence-folded`);
      await placeholder.click();
      await line.waitFor();
    }
    await surface.press('Control+Home');
    await (await marker(blocks[0][0])).click();
    await button('查找替换').click();
    const find = page.getByRole('textbox', { name: '查找文本' });
    await find.fill(blocks[0][1]);
    await find.press('Enter');
    await placeholder.waitFor({ state: 'detached' });
    check(`${kind}: searching a hidden match reveals and selects it`, await cm.evaluate((node, needle) => {
      const view = node.cmTile.root.view;
      const { from, to } = view.state.selection.main;
      return view.state.sliceDoc(from, to) === needle;
    }, blocks[0][1]));
    await find.press('Escape');
    await surface.press('Control+Home');
    await (await marker(blocks[0][0])).click();
    await surface.press('Control+a');
    await placeholder.waitFor({ state: 'detached' });
    check(`${kind}: select all unfolds the source and includes the whole document`, await cm.evaluate(node => {
      const view = node.cmTile.root.view;
      const { from, to } = view.state.selection.main;
      return from === 0 && to === view.state.doc.length;
    }));
    await surface.press('Control+Home');
    await cm.evaluate((node, fence) => {
      const view = node.cmTile.root.view;
      view.dispatch({ selection: { anchor: view.state.doc.toString().indexOf(fence) + fence.length } });
    }, blocks[0][0]);
    await (await marker(blocks[0][0])).click();
    await placeholder.waitFor();
    await surface.press('Delete');
    await placeholder.waitFor({ state: 'detached' });
    check(`${kind}: Delete at a folded edge reveals rather than deletes hidden text`, await raw() === fixture);
  }

  await selectMarkdownDisplay(page, '阅读预览');
  await windows.waitFor();
  check('reading preview starts on the first tab with details closed', await windows.isChecked() && !await detailRef.isVisible());
  const returnTo = async (reference, hide, name) => {
    await reference.press('Enter');
    await hide();
    check(`${name} reference is hidden before the backlink`, !await reference.isVisible());
    const id = await reference.getAttribute('id');
    await preview.locator(`a.data-footnote-backref[href="#${id}"]`).press('Enter');
    check(`${name} backlink reveals and focuses the reference`, await reference.isVisible() &&
      await reference.evaluate(node => node === document.activeElement));
    await shot(`disclosures-${name}-backlink`);
  };
  await windows.press('ArrowRight');
  check('native arrow key selects the next tab', await mac.isChecked());
  await returnTo(tabRef, () => mac.press('ArrowLeft'), 'tab');
  await summary.press('Enter');
  await returnTo(detailRef, () => summary.click(), 'details');
  await selectMarkdownDisplay(page, '源码');
  check('all interactions leave working source and SQLite revision unchanged', await raw() === fixture &&
    JSON.stringify(await saved()) === JSON.stringify(before));

  // Quit with non-default view state still applied, not after manually resetting it.
  await selectMarkdownDisplay(page, '分栏');
  if (!await mac.isChecked()) await windows.press('ArrowRight');
  if (!await detailRef.isVisible()) await summary.press('Enter');
  await textarea.press('Control+Home');
  await (await marker(blocks[0][0])).click();
  await placeholder.waitFor();
  check('before normal close, the source is folded and the non-default preview is visible', await mac.isChecked() &&
    await tabRef.isVisible() && await detailRef.isVisible() && await raw() === fixture);
  await shot('disclosures-before-close');
}
