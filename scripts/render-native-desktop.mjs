import path from 'node:path';
import { nativeComposition, nativeSelectionAndCopy, visibleNativeText } from './render-native-session.mjs';

/** Caller verifies PID/EXE/StartTime/appId/storage before any UI write. */
export async function verifyNativeDesktop(page, out, check) {
  const sql = (query, values = []) => page.evaluate(({ query, values }) => window.__TAURI_INTERNALS__.invoke('plugin:sql|select', { db: 'sqlite:mosaicmind.db', query, values }), { query, values });
  for (const mode of ['standard', 'compatible']) {
    await page.getByRole('button', { name: '新建笔记', exact: true }).last().click();
    const title = `隔离混合绘制 ${mode}`;
    const titleInput = page.getByRole('textbox', { name: '笔记标题', exact: true });
    await titleInput.fill(title);
    await nativeComposition(page, titleInput, out, check, `desktop-title-${mode}`);
    await page.getByRole('button', { name: '设置', exact: true }).click();
    await page.getByRole('dialog', { name: '工作台设置' }).getByRole('combobox').first().selectOption(mode);
    await page.getByRole('button', { name: '关闭设置', exact: true }).click();
    await page.getByRole('button', { name: '源码', exact: true }).click();
    const editor = page.locator(mode === 'standard' ? '.cm-content' : '.markdown-native-input');
    const source = ('隔离合成正文 original source abcdefghijklmnopqrstuvwxyz 0123456789\n').repeat(1800).slice(0, 100000);
    await editor.focus(); await page.keyboard.insertText(source);
    // Fixture insertion is a separate action from the composition under test.
    // Respect CM's existing 500ms history grouping rather than injecting both
    // in one typing group and mistaking a valid grouped undo for data loss.
    await page.waitForTimeout(600);
    await editor.evaluate(n => { window.desktopNativeWitness = n; });
    await nativeComposition(page, editor, out, check, `desktop-${mode}`);
    await nativeSelectionAndCopy(page, editor, check, `desktop-${mode}`);
    await page.keyboard.press('Control+s');
    await page.waitForFunction(async ({ title, source }) => {
      const rows = await window.__TAURI_INTERNALS__.invoke('plugin:sql|select', { db: 'sqlite:mosaicmind.db', query: 'SELECT content_json FROM notes WHERE title=? AND deleted_at IS NULL', values: [title] });
      return rows.some(r => JSON.parse(r.content_json).source === source);
    }, { title, source });
    const rows = await sql('SELECT content_json,revision FROM notes WHERE title=? AND deleted_at IS NULL', [title]);
    check(`${mode}: real native SQLite saves exact synthetic source`, rows.length === 1 && JSON.parse(rows[0].content_json).source === source);
    for (const name of ['即时编辑', '分栏', '源码']) {
      await page.getByRole('button', { name, exact: true }).click();
      check(`${mode} ${name}: same desktop editor instance`, await editor.evaluate(n => n === window.desktopNativeWitness));
    }
    await editor.focus(); await page.keyboard.press('Control+End'); await page.keyboard.insertText(' undo witness');
    await page.getByRole('button', { name: '阅读预览', exact: true }).click();
    const preview = page.locator('.markdown-preview-body'); await preview.waitFor();
    await visibleNativeText(page, preview, check, `desktop ${mode} preview`);
    await page.screenshot({ path: path.join(out, `desktop-${mode}-reading.png`) });
    await page.getByRole('button', { name: '阅读预览', exact: true }).click();
    await page.getByRole('button', { name: '撤销编辑', exact: true }).click();
    await page.waitForFunction(({ node, source }) => (node instanceof HTMLTextAreaElement ? node.value : node.cmTile.root.view.state.doc.toString()) === source, { node: await editor.elementHandle(), source });
    check(`${mode}: desktop cross-mode undo retains original session`, await editor.evaluate(n => n === window.desktopNativeWitness));
    await page.getByRole('button', { name: '源码', exact: true }).click();
    await page.emulateMedia({ forcedColors: 'active' });
    await visibleNativeText(page, editor, check, `desktop ${mode} high contrast`);
    await page.screenshot({ path: path.join(out, `desktop-${mode}-contrast.png`) });
    await page.emulateMedia({ forcedColors: 'none' });
    await page.screenshot({ path: path.join(out, `desktop-${mode}-source.png`) });
    await page.keyboard.press('Control+s');
  }
  check('native SQLite retains operation receipts for both saved notes', (await sql('SELECT COUNT(*) AS n FROM note_operations'))[0].n >= 2);
}
