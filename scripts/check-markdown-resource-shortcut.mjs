import assert from 'node:assert/strict';

export const resourceChord = 'Control+Shift+Digit6';
export const resourceLabel = '插入图片或附件…';
export const resourceBinding = `录入${resourceLabel}快捷键：Ctrl+Shift+6`;

export async function bindResourceShortcut(page, shot) {
  const button = name => page.getByRole('button', { name, exact: true });
  await button(`录入${resourceLabel}快捷键：未绑定`).press('Enter');
  const recorder = button(`正在录入${resourceLabel}快捷键`);
  await recorder.press('Control+b');
  await page.getByText('Ctrl+B 已用于加粗。', { exact: true }).waitFor();
  await recorder.press(resourceChord);
  await shot('resource-shortcut-candidate');
  await recorder.press('Enter');
  await button(resourceBinding).waitFor();
}

export const resourceDialog = page => page.getByRole('dialog', { name: '插入文档图片与附件', exact: true });

export async function checkResourceShortcut(page, editor, { shot, prefix, insert = false }) {
  const read = () => page.locator('.cm-content').evaluate(node => {
    const { doc, selection } = node.cmTile.root.view.state;
    return { source: doc.toString(), range: [selection.main.from, selection.main.to] };
  });
  await editor.focus();
  await page.keyboard.press('Control+a');
  const before = await read();
  assert.deepEqual(before, { source: 'alpha', range: [0, 5] });
  const dialog = resourceDialog(page);
  const ready = dialog.getByRole('button', { name: '确认准备资源', exact: true });
  await page.keyboard.press(resourceChord);
  await ready.waitFor();
  assert.deepEqual(await read(), before);
  await shot(`${prefix}-awaiting-confirmation`);
  await dialog.getByRole('button', { name: '取消本批', exact: true }).click();
  await dialog.waitFor({ state: 'hidden' });
  assert.deepEqual(await read(), before);
  if (!insert) return;
  await editor.press(resourceChord);
  await ready.click();
  const apply = dialog.getByRole('button', { name: '插入就绪项到当前光标', exact: true });
  await apply.waitFor();
  assert.deepEqual(await read(), before);
  await apply.click();
  const result = (await read()).source;
  assert.match(result, /^alpha!?\[[^\]]+\]\(mosaicmind-resource:[\da-f-]{36}\)$/u);
  await shot(`${prefix}-inserted`);
  await dialog.waitFor({ state: 'hidden' });
  await editor.press(resourceChord);
  await dialog.getByRole('button', { name: '关闭资源结果', exact: true }).click();
  await dialog.waitFor({ state: 'hidden' });
  await editor.press('Control+z');
  assert.deepEqual(await read(), before);
}
