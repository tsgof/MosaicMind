import { openPageEditorOptions } from './page-appearance-controls.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { selectMarkdownDisplay } from './select-markdown-display.mjs';
import { waitForSavedMarkdown } from './wait-for-saved-markdown.mjs';

export async function checkNativeImageReplacement({ page, body, button, check, shot, manifest, out, crop, restart }) {
  const expected = path.join(out, 'replacement-expected.md');
  const originalTitle = '合成验收 · 活动图片文档';
  const images = page.locator('.markdown-preview-body .managed-resource-image img');
  const waitForImages = async (first, second) => {
    await page.waitForFunction(ids => JSON.stringify(Array.from(document.querySelectorAll('.markdown-preview-body [data-resource-id]:has(img)'), n => n.dataset.resourceId)) === JSON.stringify(ids), [first, second]);
  };
  const dimensions = async () => {
    for (const index of [0, 1]) await images.nth(index).evaluate(n => n.decode());
    return images.evaluateAll(nodes => nodes.map(n => [n.naturalWidth, n.getBoundingClientRect().width, n.alt]));
  };
  const checkCropPixels = async () => {
    const pixels = await images.first().evaluate(img => {
      const canvas = document.createElement('canvas'); canvas.width = img.naturalWidth; canvas.height = img.naturalHeight;
      const context = canvas.getContext('2d'); context.drawImage(img, 0, 0);
      return [canvas.width, canvas.height, ...context.getImageData(0, 0, 1, 1).data, ...context.getImageData(319, 159, 1, 1).data];
    });
    check('PNG contains the selected two corners at exact native resolution, not resized source pixels', String(pixels) === '320,160,219,118,48,255,29,193,83,255');
  };
  if (restart) {
    await page.getByRole('button', { name: originalTitle, exact: true }).click();
    await body.waitFor();
    check('restart preserves exact replaced source and the shared original', await body.inputValue() === fs.readFileSync(expected, 'utf8'));
    await selectMarkdownDisplay(page, '分栏');
    // The unadjusted image may shrink to the preview column; only compare its intrinsic size.
    const [newImage, oldImage] = await dimensions();
    check('restart decodes both authorized managed images', newImage[0] === 320 && newImage[1] === 200 && oldImage[0] === 640);
    if (crop) await checkCropPixels();
    await shot('replacement-restart');
    return;
  }
  const fixture = async (name, width, height, color, cropSource = false) => {
    const bytes = await page.evaluate(({ width, height, color, cropSource }) => {
      const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height;
      const context = canvas.getContext('2d'); context.fillStyle = color; context.fillRect(0, 0, width, height);
      if (cropSource) { context.fillStyle = '#db7630'; context.fillRect(160, 80, 320, 160); context.fillStyle = '#1dc153'; context.fillRect(479, 239, 1, 1); }
      return canvas.toDataURL().split(',')[1];
    }, { width, height, color, cropSource });
    const file = path.join(out, name + '.png'); fs.writeFileSync(file, Buffer.from(bytes, 'base64')); return file;
  };
  const pick = async (label, file) => {
    const picker = new Promise((resolve, reject) => execFile('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', 'scripts/appearance-native-picker.ps1', '-Manifest', manifest, '-Image', file], { windowsHide: true }, (error, stdout, stderr) => error ? reject(Error(stderr || stdout || error.message)) : resolve()));
    await Promise.all([button(label).click(), picker]);
    check(`real Windows picker handled ${path.basename(file)}`, fs.existsSync(file + '.picker.json'));
  };
  await selectMarkdownDisplay(page, '源码'); await openPageEditorOptions(page);
  await page.getByRole('combobox', { name: '正文输入方式' }).selectOption('compatible'); await button('页面与阅读').click();
  await page.locator('[data-file-trigger]').click();
  await page.getByRole('menuitem', { name: '重命名…' }).click();
  await page.getByRole('textbox', { name: '新文档名称' }).fill(originalTitle);
  await button('保存名称').click();
  await body.fill('合成替换验收\n\n'); await body.press('Control+End');
  await pick('插入当前文档资源', await fixture('original', 640, 320, '#2873ab', crop));
  await button('确认准备资源').click(); await button('插入就绪项到当前光标').click();
  const oldId = (await body.inputValue()).match(/mosaicmind-resource:([a-f0-9-]{36})/u)[1];
  await button('查看资源任务').click(); await button('关闭资源结果').click();
  const original = `合成替换验收\n\n:image[![固定说明](mosaicmind-resource:${oldId} "keep title")]{width="200px" align="center"}\n\n![共享旧图](mosaicmind-resource:${oldId})\n\n末尾  \n`;
  await body.fill(original); await body.press('Control+s'); const noteId = await waitForSavedMarkdown(page, original);
  // Use the product's safe-copy flow to give a second document a legitimate binding to the original bytes.
  const copyTitle = '合成验收 · 保留旧图的工作区副本';
  await page.locator('[data-file-trigger]').click();
  await page.getByRole('menuitem', { name: '创建工作区副本…' }).click();
  await page.getByRole('textbox', { name: '副本名称' }).fill(copyTitle);
  await button('确认创建副本').click();
  await page.getByText('副本已保存在本机。原文档和草稿仍保持打开。', { exact: true }).waitFor();
  await button('返回编辑').click();
  await selectMarkdownDisplay(page, '分栏'); await dimensions();
  await button('调整图片').first().click(); await shot('replacement-panel');
  if (crop) {
    await button('裁剪图片').click();
    const width = page.getByRole('spinbutton', { name: '裁剪宽度' });
    await width.waitFor();
    check('full image is not a crop', await button('准备裁剪副本').isDisabled());
    await width.fill('700');
    check('out-of-bounds crop is blocked', await button('准备裁剪副本').isDisabled());
    await button('取消裁剪').press('Escape');
    check('Escape leaves original source and no prepared task', await body.inputValue() === original && await button('插入当前文档资源').isVisible());
    await button('裁剪图片').click();
    await width.fill('320');
    await page.getByRole('spinbutton', { name: '裁剪高度' }).fill('160');
    await page.getByRole('spinbutton', { name: '左偏移' }).fill('160');
    await page.getByRole('spinbutton', { name: '顶偏移' }).fill('80');
    const bounds = await page.locator('.image-crop-region').evaluate(node => {
      const b = node.getBoundingClientRect(), p = node.parentElement.getBoundingClientRect();
      return [Math.round(100 * (b.x - p.x) / p.width), Math.round(100 * (b.y - p.y) / p.height), Math.round(100 * b.width / p.width), Math.round(100 * b.height / p.height)];
    });
    check('preview rectangle matches source coordinates and does not edit the draft', String(bounds) === '25,25,50,50' && await body.inputValue() === original);
    await shot('crop-preview');
    await button('准备裁剪副本').click();
  } else {
    const newFile = await fixture('replacement', 320, 160, '#db7630');
    await pick('替换图片', newFile);
    await button('确认准备资源').waitFor(); await shot('replacement-selected');
    check('picking a file does not edit the draft', await body.inputValue() === original);
    await button('确认准备资源').click();
  }
  await button('确认替换此处引用').waitFor(); await shot('replacement-ready');
  check('preparation and database association do not edit the draft', await body.inputValue() === original);
  await button('确认替换此处引用').click();
  const changed = await body.inputValue(), newId = changed.match(/mosaicmind-resource:([a-f0-9-]{36})/u)[1];
  check('confirmation updates exactly the selected occurrence with fixed title/alt/presentation', newId !== oldId && changed === original.replace(oldId, newId));
  await waitForImages(newId, oldId);
  const [newImage, oldImage] = await dimensions();
  check('old resource still decodes and new image retains display settings', newImage[0] === 320 && newImage[1] === 200 && newImage[2] === '固定说明' && oldImage[0] === 640 && oldImage[2] === '共享旧图');
  if (crop) await checkCropPixels();
  await body.evaluate(n => { if (document.activeElement !== n) throw new Error('Replacement did not restore keyboard focus to the editor'); });
  await shot('replacement-applied');
  await page.keyboard.press('Control+z'); check('one undo restores exact old reference', await body.inputValue() === original);
  await waitForImages(oldId, oldId);
  const restored = await dimensions(); check('one undo restores both old image renderings', restored.every(image => image[0] === 640));
  await shot('replacement-undone');
  await body.press('Control+y'); check('redo restores only the replacement', await body.inputValue() === changed);
  await body.press('Control+s'); await waitForSavedMarkdown(page, changed);
  const history = await page.evaluate(async id => {
    const rows = await window.__TAURI_INTERNALS__.invoke('plugin:sql|select', {
      db: 'sqlite:mosaicmind.db', query: 'SELECT content_json FROM note_versions WHERE note_id=$1', values: [id],
    });
    return rows.map(row => JSON.parse(row.content_json).source);
  }, noteId);
  check('saved history retains the original references', history.includes(original));
  const copy = await page.evaluate(async ({ copyTitle, oldId, newId }) => {
    const [row] = await window.__TAURI_INTERNALS__.invoke('plugin:sql|select', {
      db: 'sqlite:mosaicmind.db', query: 'SELECT id,content_json FROM notes WHERE title=$1', values: [copyTitle],
    });
    const { bytes } = await window.__TAURI_INTERNALS__.invoke('read_document_resource', { noteId: row.id, id: oldId });
    let denied = false;
    try { await window.__TAURI_INTERNALS__.invoke('verify_document_resource', { noteId: row.id, id: newId }); }
    catch { denied = true; }
    return { source: JSON.parse(row.content_json).source, bytes, denied };
  }, { copyTitle, oldId, newId });
  check('another document retains the exact source and authorized original bytes', copy.source === original && Buffer.from(copy.bytes).equals(fs.readFileSync(path.join(out, 'original.png'))));
  check('the replacement grants no access from the other document', copy.denied);
  fs.writeFileSync(expected, changed);
}

