import { selectMarkdownDisplay } from './select-markdown-display.mjs';

// Shared browser/WebView2 regression. The desktop caller verifies its synthetic identity first.
export async function checkTitleBackdrop(page, check, screenshot, { desktop = false } = {}) {
  const open = async () => {
    if (!await page.getByRole('dialog', { name: '文字与背景', exact: true }).count()) await page.getByRole('button', { name: '文字颜色', exact: true }).click();
    await page.getByRole('tab', { name: '背景', exact: true }).click();
  };
  const titleSelector = desktop ? '[data-document-title]' : 'input[aria-label="合成笔记标题"]';
  const title = page.locator(titleSelector);
  const documentBody = page.locator('.markdown-document');
  check('document naming stays outside the Markdown background', await title.evaluate(node => !node.closest('.markdown-document')));
  check('there is no standalone title editor inside the Markdown body', await documentBody.locator('.title-input').count() === 0);
  const initial = await page.evaluate(titleSelector => {
    const view = document.querySelector('.cm-content').cmTile.root.view;
    window.titleBackdropView = view;
    return { source: view.state.doc.toString(), title: (document.querySelector(titleSelector).value ?? document.querySelector(titleSelector).getAttribute('title')), selection: view.state.selection.toJSON() };
  }, titleSelector);
  const pixels = async (color, name) => {
    const box = await page.locator('.markdown-panes > :is(.markdown-source,.markdown-preview-pane):visible').first().boundingBox();
    const capture = await page.screenshot({ clip: { x: Math.floor(box.x + box.width - 40), y: Math.floor(box.y + 106), width: 10, height: 10 } });
    return page.evaluate(async ({ png, color }) => {
      const image = new Image(); image.src = 'data:image/png;base64,' + png; await image.decode();
      const canvas = document.createElement('canvas'); canvas.width = image.width; canvas.height = image.height;
      const ctx = canvas.getContext('2d'); ctx.drawImage(image, 0, 0);
      const data = ctx.getImageData(0, 0, image.width, image.height).data;
      const rgb = color.match(/\w\w/g).map(hex => parseInt(hex, 16));
      let matching = 0;
      for (let i = 0; i < data.length; i += 4) if (rgb.every((value, channel) => Math.abs(value - data[i + channel]) <= 5)) matching++;
      return matching > image.width * image.height * .95;
    }, { png: capture.toString('base64'), color }).then(result => { check(name, result); });
  };
  if (!desktop && process.argv.includes('--title-backdrop-negative-control'))
    await page.addStyleTag({ content: '.markdown-document[data-backdrop]::before { opacity: 0 !important }' });
  await open();
  await page.getByRole('combobox', { name: '阅读增强', exact: true }).selectOption('off');
  await page.getByRole('button', { name: '图片', exact: true }).click();
  for (const [index, color] of ['c24224', '245ec2'].entries()) {
    const bitmap = await page.evaluate(color => {
      const canvas = document.createElement('canvas'); canvas.width = 800; canvas.height = 600;
      const ctx = canvas.getContext('2d'); ctx.fillStyle = '#' + color; ctx.fillRect(0, 0, 800, 600);
      return canvas.toDataURL().split(',')[1];
    }, color);
    await page.getByLabel('上传背景图片', { exact: true }).setInputFiles({ name: `正文背景回归${index}.png`, mimeType: 'image/png', buffer: Buffer.from(bitmap, 'base64') });
    await page.locator('.appearance-image-name').filter({ hasText: `正文背景回归${index}.png` }).waitFor();
    await page.keyboard.press('Escape');
    for (const inputMode of desktop ? ['compatible'] : ['standard', 'compatible']) {
      if (!desktop) await page.evaluate(async inputMode => window.editorAcceptance.settings.getState().change({ inputMode }), inputMode);
      for (const mode of ['源码', '分栏', '即时编辑', '阅读预览']) {
        await selectMarkdownDisplay(page, mode);
        await pixels(color, `${inputMode} ${mode}: replacement ${index} changes visible body pixels`);
        check(`${inputMode} ${mode}: body uses a single underlying image layer`, await documentBody.evaluate(document => {
          const panes = document.querySelector('.markdown-panes');
          const bounds = document.getBoundingClientRect(), body = panes.getBoundingClientRect();
          return getComputedStyle(document, '::before').backgroundImage.includes('data:image/')
            && getComputedStyle(panes, '::before').content === 'none'
            && bounds.top <= body.top + 1 && bounds.bottom >= body.bottom - 1 && body.height > 0;
        }));
      }
    }
    await screenshot('title-backdrop-image-' + index);
    await open();
  }
  await page.getByRole('button', { name: '移除背景图片', exact: true }).click();
  await page.keyboard.press('Escape');
  check('removing the image clears the shared body paint', await documentBody.evaluate(document => {
    return getComputedStyle(document, '::before').backgroundImage === 'none'
      && getComputedStyle(document.querySelector('.markdown-panes'), '::before').content === 'none';
  }));
  check('background changes retain title, exact source, editor and selection', await page.evaluate(({ initial, titleSelector }) => {
    const view = document.querySelector('.cm-content').cmTile.root.view;
    return view === window.titleBackdropView && view.state.doc.toString() === initial.source
      && (document.querySelector(titleSelector).value ?? document.querySelector(titleSelector).getAttribute('title')) === initial.title
      && JSON.stringify(view.state.selection.toJSON()) === JSON.stringify(initial.selection);
  }, { initial, titleSelector }));
}
