import fs from 'node:fs';
import path from 'node:path';
import { openPageEditorOptions } from './page-appearance-controls.mjs';
import { selectMarkdownDisplay } from './select-markdown-display.mjs';
import { waitForSavedMarkdown } from './wait-for-saved-markdown.mjs';

export async function checkNativeScatter(page, { restart, check, shot, out }) {
  const button = name => page.getByRole('button', { name, exact: true });
  const scatter = page.getByRole('group', { name: '散点图：X / Y' }).locator('svg');
  const evidence = path.join(out, 'scatter-source.json');
  if (!await page.locator('.cm-editor').count()) {
    if (await page.locator('.note-list-item').count()) await page.locator('.note-list-item').first().click();
    else await page.locator('[aria-label="新建笔记"]').click();
  }
  if (restart) {
    await selectMarkdownDisplay(page, '阅读预览');
    await scatter.waitFor();
    const expected = JSON.parse(fs.readFileSync(evidence, 'utf8')).linked;
    await waitForSavedMarkdown(page, expected);
    check('normal restart preserves scatter data and binding', await scatter.isVisible());
    await shot('scatter-restart');
    return;
  }
  await page.locator('.cm-editor').waitFor();
  await selectMarkdownDisplay(page, '源码');
  await openPageEditorOptions(page);
  await page.getByRole('combobox', { name: '正文输入方式' }).selectOption('standard');
  await button('页面与阅读').click();
  const body = page.locator('.cm-content[contenteditable="true"]');
  const readSource = () => page.locator('.cm-content').evaluate(el => el.cmTile.root.view.state.doc.toString());
  const scatterSource = '| X | Y | 大小 | 分组 |\n| --- | --- | --- | --- |\n| 10 | 20 | 5 | 甲 |\n| 20 | 10 | 8 | 乙 |\n';
  await body.click();
  await body.press('Control+a');
  await page.keyboard.insertText(scatterSource);
  await waitForSavedMarkdown(page, scatterSource);
  await selectMarkdownDisplay(page, '分栏');
  await button('图示').click();
  await button('从文中表格制图…').click();
  await page.getByRole('button', { name: /X \/ Y/ }).click();
  await page.getByRole('combobox', { name: '图表类型' }).selectOption('scatter');
  await page.getByRole('combobox', { name: '点大小列' }).selectOption('2');
  await page.getByRole('combobox', { name: '分组列' }).selectOption('3');
  await button('预览图表').click();
  await scatter.waitFor();
  const previewSource = await readSource();
  fs.writeFileSync(evidence, JSON.stringify({ scatterSource, previewSource }, null, 2));
  check('native scatter preview does not write the draft', previewSource === scatterSource);
  await button('插入联动散点图').press('Enter');
  await button('关闭表格编辑').click();
  const linked = await readSource();
  check('native scatter inserts only the v1 mapping', linked.startsWith(scatterSource + '\n```table-scatter\n{"version":1,"x":"X","y":"Y","size":"大小","group":"分组"}'));
  await waitForSavedMarkdown(page, linked);
  await selectMarkdownDisplay(page, '阅读预览');
  await scatter.waitFor();
  check('native scatter renders in reading and mapping is durable', await scatter.isVisible());
  await shot('scatter-reading');

  fs.writeFileSync(evidence, JSON.stringify({ linked }, null, 2));
}
