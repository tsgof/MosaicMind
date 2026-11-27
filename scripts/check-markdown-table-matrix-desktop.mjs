import fs from 'node:fs';
import path from 'node:path';
import { openPageEditorOptions } from './page-appearance-controls.mjs';
import { selectMarkdownDisplay } from './select-markdown-display.mjs';
import { waitForSavedMarkdown } from './wait-for-saved-markdown.mjs';

export async function checkNativeMatrix(page, { restart, check, shot, out }) {
  const button = name => page.getByRole('button', { name, exact: true });
  const chart = label => page.getByRole('group', { name: label, exact: true }).locator('svg');
  const evidence = path.join(out, 'matrix-source.json');
  if (!await page.locator('.cm-editor').count()) {
    if (await page.locator('.note-list-item').count()) await page.locator('.note-list-item').first().click();
    else await page.locator('[aria-label="新建笔记"]').click();
  }
  if (restart) {
    await selectMarkdownDisplay(page, '阅读预览');
    await waitForSavedMarkdown(page, JSON.parse(fs.readFileSync(evidence, 'utf8')).linked);
    await chart('雷达图').waitFor(); await chart('热力图').waitFor();
    check('restart preserves both matrix charts', await chart('雷达图').isVisible() && await chart('热力图').isVisible());
    await shot('matrix-restart');
    return;
  }
  await page.locator('.cm-editor').waitFor();
  await selectMarkdownDisplay(page, '源码');
  await openPageEditorOptions(page);
  await page.getByRole('combobox', { name: '正文输入方式' }).selectOption('standard');
  await button('页面与阅读').click();
  const body = page.locator('.cm-content[contenteditable="true"]');
  const readSource = () => page.locator('.cm-content').evaluate(el => el.cmTile.root.view.state.doc.toString());
  const fixture = '| 对象 | 速度 | 稳定 | 精度 |\n| --- | --- | --- | --- |\n| A | 10 | 20 | 30 |\n| B | 20 | 15 | 18 |\n';
  await body.click(); await body.press('Control+a'); await page.keyboard.insertText(fixture);
  await waitForSavedMarkdown(page, fixture);
  await selectMarkdownDisplay(page, '分栏');
  for (const [kind, label] of [['radar', '雷达图'], ['heatmap', '热力图']]) {
    const source = await readSource();
    await button('图示').click();
    await button('从文中表格制图…').click();
    await page.getByRole('button', { name: /对象 \/ 速度/ }).click();
    await page.getByRole('combobox', { name: '图表类型' }).selectOption(kind);
    await button('预览图表').click();
    await chart(label).waitFor();
    check(`${kind} preview does not change the saved draft`, await readSource() === source);
    await shot(`${kind}-preview`);
    await button(`插入联动${label}`).press('Enter');
    await button('关闭表格编辑').click();
    const bound = await readSource();
    check(`${kind} inserts the binding only`, bound.replace(new RegExp(`\\n\\n\x60\x60\x60table-${kind}\\n[^\\n]+\\n\x60\x60\x60\\n`, 'u'), '') === source);
    await waitForSavedMarkdown(page, bound);
  }
  fs.writeFileSync(evidence, JSON.stringify({ linked: await readSource() }));
  await selectMarkdownDisplay(page, '阅读预览');
  await chart('雷达图').waitFor(); await chart('热力图').waitFor();
  check('both charts render in reading mode', await chart('雷达图').isVisible() && await chart('热力图').isVisible());
  await shot('matrix-reading');
}
