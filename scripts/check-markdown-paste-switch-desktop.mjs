import { openPageEditorOptions } from './page-appearance-controls.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { selectMarkdownDisplay } from './select-markdown-display.mjs';
import { waitForSavedMarkdown } from './wait-for-saved-markdown.mjs';

// Called only after the shared desktop driver verifies the process, appId, DB and bundle.
export async function checkNativePasteSwitch(page, { restart, out, check, shot }) {
  const button = (name) => page.getByRole('button', { name, exact: true });
  const body = page.locator('textarea.markdown-native-input');
  const original = '格式目标\n\n# 格式与双栏验收\n\n末尾原文  \n';
  const rich = '**粘贴重点**' + original,
    plain = '粘贴重点' + original;
  const group = page.getByRole('group', { name: '粘贴格式', exact: true });
  if (!(await page.locator('.cm-editor').count())) {
    if (await page.locator('.note-list-item').count()) await page.locator('.note-list-item').first().click();
    else if (!restart) await page.locator('[aria-label="新建笔记"]').click();
  }
  await page.locator('.cm-editor').waitFor();
  if (restart) {
    const expected = fs.readFileSync(path.join(out, 'paste-switch-saved.md'), 'utf8');
    await body.waitFor();
    check(
      'W01 restart restores exact Markdown and does not restore a transient popup',
      (await body.inputValue()) === expected && (await group.count()) === 0,
    );
    await shot('w01-restart');
    return;
  }
  await selectMarkdownDisplay(page, '源码');
  await openPageEditorOptions(page);
  await page.getByRole('combobox', { name: '正文输入方式' }).selectOption('compatible');
  await button('页面与阅读').click();
  await body.fill(original);
  await selectMarkdownDisplay(page, '分栏');
  await body.press('Control+Home');
  const paste = () =>
    body.evaluate((node) => {
      const clipboardData = new DataTransfer();
      clipboardData.setData('text/html', '<b>粘贴重点</b>');
      clipboardData.setData('text/plain', '粘贴重点');
      node.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }));
    });
  const preview = page.locator('.markdown-preview-body');
  const strong = preview.locator('strong').filter({ hasText: '粘贴重点' });
  await paste();
  try {
    await group.waitFor({ timeout: 4000 });
  } catch (error) {
    const details = await page.evaluate(() => {
      const editor = document.querySelector('.cm-editor');
      const input = editor?.querySelector('textarea.markdown-native-input');
      const bubble = editor?.querySelector('.cherry-switch-paste');
      const rect = (node) => node?.getBoundingClientRect().toJSON();
      return {
        editor: rect(editor),
        input: rect(input),
        viewport: rect(editor?.querySelector('.cm-scroller')),
        bubble: rect(bubble),
        bubbleStyle: bubble?.getAttribute('style'),
        nativeSelection: [input?.selectionStart, input?.selectionEnd],
        active: document.activeElement?.className,
        notice: document.querySelector('.markdown-notice')?.textContent,
      };
    });
    fs.writeFileSync(path.join(out, 'paste-switch-geometry.json'), JSON.stringify(details, null, 2));
    throw error;
  }
  await strong.waitFor();
  check(
    'W01 WebView2 converts rich clipboard and selects the exact pasted range',
    (await body.inputValue()) === rich &&
      (await body.evaluate((node) => node.selectionStart === 0 && node.selectionEnd === 8)),
  );
  await shot('w01-md');
  await body.press('Alt+Shift+F10');
  const text = group.getByRole('button', { name: '粘贴为纯文本格式' });
  check(
    'W01 WebView2 keyboard reaches the TEXT button',
    await text.evaluate((node) => node === document.activeElement),
  );
  await text.press('Enter');
  await strong.waitFor({ state: 'detached' });
  check(
    'W01 WebView2 updates exact source and split preview after TEXT',
    (await body.inputValue()) === plain && (await preview.innerText()).includes('粘贴重点格式目标'),
  );
  await shot('w01-text');
  await text.press('Escape');
  await group.waitFor({ state: 'detached' });
  check(
    'W01 WebView2 Escape restores the textarea focus',
    await body.evaluate((node) => node === document.activeElement),
  );
  await body.press('Control+z');
  check('W01 WebView2 one undo restores the original rich variant', (await body.inputValue()) === rich);
  await body.press('Control+z');
  check('W01 WebView2 second undo restores the exact initial source', (await body.inputValue()) === original);
  await body.press('Control+Home');
  await paste();
  await text.click();
  await waitForSavedMarkdown(page, plain);
  check('W01 format switch persists through the existing SQLite save path', true);
  fs.writeFileSync(path.join(out, 'paste-switch-saved.md'), plain);
}
