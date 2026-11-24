export const pageAppearance = page => page.getByRole('group', { name: '页面图片与阅读增强', exact: true });
export async function openPageAppearance(page) {
  const group = pageAppearance(page);
  if (!await group.count()) await page.getByRole('button', { name: '页面与阅读', exact: true }).click();
  await group.waitFor();
  return group;
}
export async function openPageEditorOptions(page) {
  const group = await openPageAppearance(page);
  const summary = group.getByText('更多编辑选项', { exact: true });
  if (!await summary.evaluate(node => node.parentElement.open)) await summary.click();
  return group;
}
export async function openPaperSettings(page) {
  if (await pageAppearance(page).count()) await page.keyboard.press('Escape');
  await page.getByRole('button', { name: '工作台设置：主题与纸面', exact: true }).click();
  return page.getByRole('dialog', { name: '工作台设置', exact: true });
}
export async function setDefaultTextColor(page, color) {
  const dialog = await openPaperSettings(page);
  await dialog.getByText('默认正文颜色', { exact: true }).first().click();
  if (color) await dialog.getByLabel('默认正文颜色', { exact: true }).fill(color);
  else {
    const reset = dialog.getByRole('button', { name: '恢复自动文字颜色', exact: true });
    if (await reset.isEnabled()) await reset.click();
  }
  await dialog.getByRole('button', { name: '关闭设置', exact: true }).click();
}
