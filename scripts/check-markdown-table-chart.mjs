import { selectMarkdownDisplay } from './select-markdown-display.mjs';

export async function checkMarkdownTableChart(page, check, screenshot, source) {
  const button = name => page.getByRole('button', { name, exact: true });
  const select = name => page.getByRole('combobox', { name, exact: true });
  const original = await source();
  await button('编辑表格').first().click();
  const toggle = button('从表格生成图表');
  await toggle.press('Enter');
  const insert = button('在表格下方插入图表');
  const image = page.getByRole('img', { name: '表格数据图表预览，原始数据见下方明细' });
  check('chart writing requires a rendered preview', await insert.isDisabled());
  await select('数值列').selectOption('2');
  await button('预览图表').click();
  check('inline-marked category is rejected without writing', (await page.getByRole('alert').textContent()).includes('纯文本') && await source() === original && await insert.isDisabled());
  await select('类别列').selectOption('1');
  const preview = async () => {
    await button('预览图表').click();
    await image.waitFor();
    if (process.argv.includes('--chart-paint-negative-control')) await image.evaluate(node => {
      node.src = 'data:image/svg+xml;base64,' + btoa('<svg xmlns="http://www.w3.org/2000/svg" width="160" height="96"/>');
    });
    await image.evaluate(node => node.decode());
    return image.evaluate(node => {
      const canvas = document.createElement('canvas'); canvas.width = 160; canvas.height = 96;
      const ctx = canvas.getContext('2d'); ctx.drawImage(node, 0, 0, 160, 96);
      const pixels = ctx.getImageData(0, 0, 160, 96).data;
      let ink = 0;
      for (let i = 0; i < pixels.length; i += 4) if (pixels[i + 3] > 150 && Math.min(pixels[i], pixels[i + 1], pixels[i + 2]) < 220) ink++;
      return ink > 120;
    });
  };
  check('Mermaid bar chart preview paints data', await preview());
  check('preview leaves the exact source unchanged', await source() === original);
  await screenshot('table-chart-bar-dark');
  await select('图表类型').selectOption('line');
  check('changing chart options invalidates the prior preview', await insert.isDisabled());
  check('Mermaid line preview paints without inserting', await preview() && await source() === original);
  await select('图表类型').selectOption('pie');
  await page.setViewportSize({ width: 560, height: 850 });
  await page.evaluate(() => { document.documentElement.dataset.theme = 'light'; });
  check('Mermaid pie preview paints at 560px', await preview());
  check('chart preview stays inside the panel', await image.evaluate(node => node.getBoundingClientRect().right <= innerWidth));
  await image.scrollIntoViewIfNeeded();
  await screenshot('table-chart-pie-narrow-light');
  await insert.click();
  const offset = original.indexOf('\n\n', original.indexOf('| 左对齐'));
  const expected = original.slice(0, offset) + '\n\n```mermaid\npie showData\n    "内容" : 42\n```\n' + original.slice(offset);
  check('insert keeps every existing byte and places one snapshot below the table', await source() === expected);
  await button('关闭表格编辑').click();
  const rendered = page.locator('.markdown-preview-body .markdown-mermaid img');
  await rendered.nth(1).waitFor();
  check('inserted pie diagram is rendered in the document', await rendered.count() === 2);
  await button('撤销编辑').click();
  check('one undo removes only the generated chart', await source() === original);
  await page.setViewportSize({ width: 1280, height: 850 });
  await page.evaluate(() => { document.documentElement.dataset.theme = 'dark'; });
  await selectMarkdownDisplay(page, '分栏');
}
