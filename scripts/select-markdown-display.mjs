const choices = new Map([['源码', 'source'], ['分栏', 'split'], ['即时编辑', 'live'], ['阅读预览', 'preview']]);
export async function selectMarkdownDisplay(page, name) {
  const select = page.getByRole('combobox', { name: 'Markdown 显示方式', exact: true });
  if (await select.isVisible()) await select.selectOption(choices.get(name));
  else await page.getByRole('button', { name, exact: true }).click();
}
