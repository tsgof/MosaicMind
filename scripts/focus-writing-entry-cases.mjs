export async function openFocusWritingCommand(page, label) {
  await page.keyboard.press('Control+Shift+P');
  const palette = page.getByRole('dialog', { name: '命令面板', exact: true });
  const search = palette.getByRole('combobox', { name: '搜索命令' });
  await search.fill(label);
  await palette.getByRole('option', { name: label, exact: true }).waitFor();
  return search;
}

export async function toggleFocusWriting(page, label) {
  await (await openFocusWritingCommand(page, label)).press('Enter');
  await page.getByRole('dialog', { name: '命令面板', exact: true }).waitFor({ state: 'hidden' });
}

export async function checkFocusWritingEntry(page, check, shot) {
  const topbar = page.locator('.topbar');
  const nav = topbar.locator('button[aria-controls="workspace-navigation"]');
  const sidebar = page.locator('#workspace-navigation');
  const body = page.getByRole('textbox', { name: '笔记正文', exact: true });
  await body.waitFor();
  const noButton = async () => await topbar.getByRole('button', { name: /专注写作/ }).count() === 0;
  check('topbar has one sidebar toggle and no duplicate writing button', await nav.count() === 1 && await noButton());
  if (!await sidebar.isVisible()) await nav.press('Enter');
  await sidebar.waitFor();
  await shot('single-sidebar-toggle');
  await nav.press('Enter');
  check('sidebar toggle still closes the library with the keyboard', !await sidebar.isVisible() && await nav.getAttribute('aria-expanded') === 'false');
  await nav.press('Space');
  check('sidebar toggle restores the library without moving focus', await sidebar.isVisible() && await nav.evaluate(node => node === document.activeElement));
  await body.focus();
  await toggleFocusWriting(page, '专注写作');
  check('palette command hides navigation and returns focus to the editor', !await sidebar.isVisible() && await noButton() &&
    await body.evaluate(node => node === document.activeElement));
  const exit = await openFocusWritingCommand(page, '退出专注写作');
  await shot('focus-writing-palette-exit');
  await exit.press('Enter');
  check('palette exit restores navigation and preserves the editor', await sidebar.isVisible() &&
    await body.evaluate(node => node === document.activeElement));
}
