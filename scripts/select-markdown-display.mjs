export async function selectMarkdownDisplay(page, name) {
  await page.getByRole('group', { name: 'Markdown 显示方式', exact: true }).getByRole('button', { name, exact: true }).click();
}
