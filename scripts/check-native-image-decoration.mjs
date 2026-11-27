import { waitForSavedMarkdown } from './wait-for-saved-markdown.mjs';

export async function checkNativeImageDecoration({ page, body, check, shot, button, client, noteId }) {
  const original = await body.inputValue();
  const trigger = button('图片样式').first();
  const bar = page.getByRole('group', { name: '图片样式工具条' });
  await trigger.click(); await bar.waitFor();
  await bar.getByRole('button', { name: '圆角', exact: true }).press('Enter');
  const expected = original.replace('width="200px" align="center"', 'width="200px" align="center" decoration="radius"');
  await page.waitForFunction(() => getComputedStyle(document.querySelector('.markdown-preview-body img')).borderRadius === '15px');
  check('native style toggle preserves stored width and image reference', await body.inputValue() === expected);
  await shot('decoration-native');
  await trigger.waitFor(); await bar.getByRole('button', { name: '圆角', exact: true }).press('Escape');
  await button('撤销编辑').click();
  check('native style is one undo', await body.inputValue() === original);
  await button('重做编辑').click();
  await waitForSavedMarkdown(page, expected);
  const { tools } = await client.listTools();
  check('native SDK discovers both image style tools', ['markdown_image_styles_v1', 'markdown_image_style_set_v1'].every(name => tools.some(tool => tool.name === name)));
  check('native save keeps the same note identity', await waitForSavedMarkdown(page, expected) === noteId);
  return expected;
}
