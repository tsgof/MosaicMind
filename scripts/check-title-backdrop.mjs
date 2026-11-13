// Shared browser/WebView2 regression. The desktop caller verifies its synthetic identity first.
export async function checkTitleBackdrop(page, check, screenshot, { desktop = false } = {}) {
  const open = async () => {
    if (!await page.getByRole('dialog', { name: '文字与背景', exact: true }).count()) await page.getByRole('button', { name: '文字颜色', exact: true }).click();
    await page.getByRole('tab', { name: '背景', exact: true }).click();
  };
  const initial = await page.evaluate(() => {
    const view = document.querySelector('.cm-content').cmTile.root.view;
    window.titleBackdropView = view;
    return { source: view.state.doc.toString(), title: document.querySelector('.title-input').value, selection: view.state.selection.toJSON() };
  });
  const title = page.getByRole('textbox', { name: '笔记标题', exact: true });
  const pixels = async (color, name) => {
    const box = await title.boundingBox();
    const capture = await page.screenshot({ clip: { x: box.x + box.width - 18, y: box.y + 4, width: 10, height: 10 } });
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
  await open();
  await page.getByRole('combobox', { name: '阅读增强', exact: true }).selectOption('off');
  await page.getByRole('button', { name: '图片', exact: true }).click();
  for (const [index, color] of ['c24224', '245ec2'].entries()) {
    const bitmap = await page.evaluate(color => {
      const canvas = document.createElement('canvas'); canvas.width = 800; canvas.height = 600;
      const ctx = canvas.getContext('2d'); ctx.fillStyle = '#' + color; ctx.fillRect(0, 0, 800, 600);
      return canvas.toDataURL().split(',')[1];
    }, color);
    await page.getByLabel('上传背景图片', { exact: true }).setInputFiles({ name: `标题背景回归${index}.png`, mimeType: 'image/png', buffer: Buffer.from(bitmap, 'base64') });
    await page.locator('.appearance-image-name').filter({ hasText: `标题背景回归${index}.png` }).waitFor();
    await page.keyboard.press('Escape');
    for (const inputMode of desktop ? ['compatible'] : ['standard', 'compatible']) {
      if (!desktop) await page.evaluate(async inputMode => window.editorAcceptance.settings.getState().change({ inputMode }), inputMode);
      for (const mode of ['源码', '分栏', '即时编辑', '阅读预览']) {
        await page.getByRole('button', { name: mode, exact: true }).click();
        await pixels(color, `${inputMode} ${mode}: replacement ${index} changes visible title pixels`);
        check(`${inputMode} ${mode}: title and body share a continuous image layer`, await title.evaluate(input => {
          const document = input.closest('.markdown-document'), panes = document.querySelector('.markdown-panes');
          const bounds = document.getBoundingClientRect(), title = input.getBoundingClientRect(), body = panes.getBoundingClientRect();
          return getComputedStyle(document, '::before').backgroundImage.includes('data:image/')
            && getComputedStyle(panes, '::before').content === 'none'
            && bounds.top <= title.top && bounds.bottom >= body.bottom && body.height > 0;
        }));
      }
    }
    await screenshot('title-backdrop-image-' + index);
    await open();
  }
  await page.getByRole('button', { name: '移除背景图片', exact: true }).click();
  await page.keyboard.press('Escape');
  check('removing the image clears title and body together', await title.evaluate(input => {
    const document = input.closest('.markdown-document');
    return getComputedStyle(document, '::before').backgroundImage === 'none'
      && getComputedStyle(document.querySelector('.markdown-panes'), '::before').content === 'none';
  }));
  check('background changes retain title, exact source, editor and selection', await page.evaluate(initial => {
    const view = document.querySelector('.cm-content').cmTile.root.view;
    return view === window.titleBackdropView && view.state.doc.toString() === initial.source
      && document.querySelector('.title-input').value === initial.title
      && JSON.stringify(view.state.selection.toJSON()) === JSON.stringify(initial.selection);
  }, initial));
}
