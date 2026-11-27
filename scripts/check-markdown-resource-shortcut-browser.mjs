import assert from 'node:assert/strict';
import { bindResourceShortcut, checkResourceShortcut, resourceBinding, resourceChord, resourceDialog } from './check-markdown-resource-shortcut.mjs';
import { selectMarkdownDisplay } from './select-markdown-display.mjs';

export async function checkResourceShortcutBrowser({ page, help, chooseInput, check, close, screenshot }) {
  await selectMarkdownDisplay(page, '源码');
  const standard = page.locator('.markdown-source .cm-content');
  const native = page.locator('.markdown-native-input');
  const expectIdle = async () => {
    assert.equal(await page.evaluate(() => window.editorAcceptance.store.getState().resourceTasks.getState().phase), 'idle');
  };
  await check('resource-shortcut-unbound', async () => { await standard.press(resourceChord); await expectIdle(); });
  await check('resource-shortcut-binding', async () => {
    await help.click(); await bindResourceShortcut(page, screenshot); await close();
  });
  await check('resource-shortcut-standard', () => checkResourceShortcut(page, standard, { shot: screenshot, prefix: 'resource-standard', insert: true }));
  await chooseInput('compatible');
  await selectMarkdownDisplay(page, '分栏');
  await check('resource-shortcut-compatible', () => checkResourceShortcut(page, native, { shot: screenshot, prefix: 'resource-compatible' }));
  await check('resource-shortcut-input-boundaries', async () => {
    await native.dispatchEvent('compositionstart', { bubbles: true });
    await native.press(resourceChord); await expectIdle();
    await native.dispatchEvent('compositionend', { bubbles: true });
    await native.press('Control+f');
    const field = page.getByRole('textbox', { name: '查找文本', exact: true });
    await field.press(resourceChord); await expectIdle();
    await field.press('Escape');
    await page.evaluate(() => window.editorAcceptance.renderEditor(true, true));
    await native.press(resourceChord); await expectIdle();
    await page.evaluate(() => window.editorAcceptance.renderEditor(false, true));
  });
  await check('resource-shortcut-disabled-and-reloaded', async () => {
    await help.click();
    await page.getByRole('button', { name: '禁用自定义快捷键', exact: true }).click();
    await close(); await page.reload();
    await page.waitForFunction(() => window.editorAcceptance?.settings.getState().status === 'saved');
    await chooseInput('compatible'); await selectMarkdownDisplay(page, '源码');
    await native.press(resourceChord); await expectIdle();
    await help.click();
    await page.getByRole('button', { name: resourceBinding, exact: true }).waitFor();
    await page.getByRole('button', { name: '启用自定义快捷键', exact: true }).click();
    await close();
    await native.press(resourceChord);
    await resourceDialog(page).getByRole('button', { name: '取消本批', exact: true }).click();
    await expectIdle();
  });
}
