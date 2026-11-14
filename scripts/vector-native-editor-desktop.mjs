import path from 'node:path';
import fs from 'node:fs';

/** Invoked only after the desktop runner verifies its fresh native identity. */
export async function verifyNativeVectorEditorDesktop(page, out, check) {
  await page.getByRole('button', { name: '新建笔记', exact: true }).last().click();
  await page.getByRole('textbox', { name: '笔记标题', exact: true }).fill('隔离 SVG 兼容正文');
  await page.getByRole('button', { name: '设置', exact: true }).click();
  await page.getByRole('dialog', { name: '工作台设置' }).getByRole('combobox').first().selectOption('compatible');
  await page.getByRole('button', { name: '关闭设置', exact: true }).click();
  await page.getByRole('button', { name: '源码', exact: true }).click();
  const input = page.locator('.markdown-native-input'), paint = page.locator('.native-markdown-paint');
  const source = ('Native SVG desktop 中文 🧩\t source abcdefghijklmnopqrstuvwxyz\n').repeat(1800).slice(0, 100000);
  await input.focus(); await page.keyboard.insertText(source);
  await page.waitForFunction(() => document.querySelector('.native-markdown-paint')?.textContent.includes('Native SVG desktop'));
  await input.evaluate(node => { window.nativeDesktopWitness = node; });
  await page.keyboard.press('Control+s');
  await page.waitForFunction(async expected => {
    const rows = await window.__TAURI_INTERNALS__.invoke('plugin:sql|select', { db: 'sqlite:mosaicmind.db', query: 'SELECT content_json FROM notes WHERE title=? AND deleted_at IS NULL', values: ['隔离 SVG 兼容正文'] });
    return rows.some(row => JSON.parse(row.content_json).source === expected);
  }, source);
  check('desktop compatible SVG commits exact 100k source through native Repository', await input.inputValue() === source);
  await input.blur();
  const before = await input.locator('..').screenshot();
  await paint.evaluate(node => { node.style.visibility = 'hidden'; });
  check('desktop compatible SVG pixel negative has no native glyph fallback', !before.equals(await input.locator('..').screenshot()) &&
    await input.evaluate(node => getComputedStyle(node).webkitTextFillColor === 'rgba(0, 0, 0, 0)'));
  await paint.evaluate(node => { node.style.visibility = ''; });
  await input.focus(); await page.keyboard.press('Control+End'); await page.keyboard.insertText(' original history');
  await page.getByRole('button', { name: '即时编辑', exact: true }).click();
  await page.getByRole('button', { name: '撤销编辑', exact: true }).click();
  await page.getByRole('button', { name: '源码', exact: true }).click();
  await page.waitForFunction(expected => document.querySelector('.markdown-native-input')?.value === expected, source);
  check('desktop compatible cross-mode undo retains original native input', await input.inputValue() === source && await input.evaluate(node => node === window.nativeDesktopWitness));
  await input.focus(); await page.keyboard.press('Control+Home'); await page.keyboard.press('Shift+ArrowRight');
  await page.waitForFunction(() => document.querySelector('.native-svg-selection'));
  await page.screenshot({ path: path.join(out, 'desktop-native-selection.png') });
  await page.keyboard.press('ArrowRight');
  await page.waitForFunction(() => document.querySelector('.native-svg-caret'));
  check('desktop compatible SVG selection preserves native selection and caret', await input.evaluate(node => node.selectionStart === 1 && node.selectionEnd === 1));
  const cdp = await page.context().newCDPSession(page);
  await page.keyboard.press('Control+End');
  try {
    await cdp.send('Input.imeSetComposition', { text: '组合测试', selectionStart: 4, selectionEnd: 4 });
    await page.waitForFunction(() => document.querySelector('.native-markdown-paint')?.textContent.includes('组合测试') && document.querySelector('.native-svg-composition'));
    await page.screenshot({ path: path.join(out, 'desktop-native-composition.png') });
    await cdp.send('Input.insertText', { text: '组合测试' });
    await page.keyboard.press('Control+z');
    await page.waitForFunction(expected => document.querySelector('.markdown-native-input')?.value === expected, source);
    check('desktop compatible CDP composition draws SVG preedit and uses original undo', true);
  } finally { await cdp.detach(); }
  await page.keyboard.press('Control+s');
  await page.waitForFunction(() => document.querySelector('.inspector .metadata dd')?.textContent === '已保存在本机');
  check('desktop composition returns to a confirmed saved status after undo', !await page.getByRole('button', { name: '重试保存', exact: true }).count());
  await page.emulateMedia({ forcedColors: 'active' });
  await page.screenshot({ path: path.join(out, 'desktop-native-contrast.png') });
  check('desktop native high contrast retains SVG glyphs and hidden native ink', await paint.locator('text').count() > 0 &&
    await input.evaluate(node => getComputedStyle(node).webkitTextFillColor === 'rgba(0, 0, 0, 0)'));
  await page.emulateMedia({ forcedColors: 'none' });
  await page.screenshot({ path: path.join(out, 'desktop-native-svg.png') });
  fs.writeFileSync(path.join(out, 'native-desktop-source.json'), JSON.stringify({ length: source.length, sameInput: await input.evaluate(node => node === window.nativeDesktopWitness), realSystemIME: 'pending' }));
}
