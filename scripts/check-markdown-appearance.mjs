import assert from 'node:assert/strict';

// Reuses check-cherry-workbench's isolated Edge/profile and memory-only synthetic workspace.
export async function checkMarkdownAppearance(page, check, screenshot) {
  await page.getByRole('button', { name: '源码', exact: true }).click();
  await page.evaluate(async () => window.editorAcceptance.settings.getState().change({ inputMode: 'standard' }));
  const original = await page.evaluate(() => {
    window.appearanceView = window.editorAcceptance.view();
    return window.editorAcceptance.store.getState().draft.content.source;
  });
  const body = page.getByRole('textbox', { name: '笔记正文' });
  await body.click(); await page.keyboard.press('Control+Home'); await page.keyboard.press('Shift+ArrowRight');
  const open = async () => { if (!await page.getByRole('dialog', { name: '文字与背景', exact: true }).count()) await page.getByRole('button', { name: '文字颜色', exact: true }).click(); };
  await open(); await screenshot('appearance-text-light');
  const hex = page.getByRole('textbox', { name: '文字颜色 HEX', exact: true });
  await hex.fill('#abcd');
  check('invalid HEX cannot change source', await page.getByRole('button', { name: '应用颜色' }).isDisabled() && original === await page.evaluate(() => window.editorAcceptance.store.getState().draft.content.source));
  await hex.fill('#157b66'); await page.getByRole('button', { name: '应用颜色' }).click();
  await page.waitForFunction(() => window.editorAcceptance.store.getState().draft.content.source.startsWith('!!#157b66 '));
  check('custom HEX formats the existing selection and preserves the rest of source', await page.evaluate(original => {
    const source = window.editorAcceptance.store.getState().draft.content.source;
    return source === '!!#157b66 ' + original[0] + '!!' + original.slice(1);
  }, original));
  await page.getByRole('button', { name: '撤销编辑', exact: true }).click();
  check('custom color has one complete undo', original === await page.evaluate(() => window.editorAcceptance.store.getState().draft.content.source));
  await open();
  check('recent colors survive closing the panel', await page.getByRole('button', { name: '选择颜色 #157b66' }).count() === 1);
  await page.getByRole('tab', { name: '文字', exact: true }).focus(); await page.keyboard.press('ArrowRight');
  check('tabs support arrow-key navigation', await page.getByRole('tab', { name: '背景', exact: true }).getAttribute('aria-selected') === 'true');
  await page.getByRole('button', { name: '纯色', exact: true }).click();
  await page.getByRole('button', { name: '背景薄荷', exact: true }).click(); await screenshot('appearance-color-background-light');
  check('paper colors apply to the real editor', await page.locator('.markdown-panes').evaluate(node => node.dataset.backdrop === 'color' && getComputedStyle(node).getPropertyValue('--backdrop-color').trim() === '#dce7e3'));
  await page.getByRole('button', { name: '图片', exact: true }).click();
  const bitmap = await page.evaluate(() => {
    const canvas = document.createElement('canvas'); canvas.width = 1200; canvas.height = 800;
    const ctx = canvas.getContext('2d'), sky = ctx.createLinearGradient(0, 0, 0, 800);
    sky.addColorStop(0, '#8ab6c4'); sky.addColorStop(.5, '#d4b99a'); sky.addColorStop(1, '#f1d5a6'); ctx.fillStyle = sky; ctx.fillRect(0, 0, 1200, 800);
    ctx.fillStyle = '#f5dbad'; ctx.beginPath(); ctx.arc(860, 210, 95, 0, Math.PI * 2); ctx.fill();
    for (const [points, color] of [[[0, 520, 250, 140, 680, 630, 950, 370, 1200, 600], '#688d92'], [[0, 650, 440, 370, 820, 680, 1200, 430], '#3e7376'], [[0, 730, 390, 610, 760, 740, 1200, 620], '#24585e']]) {
      ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(0, 800);
      for (let i = 0; i < points.length; i += 2) ctx.lineTo(points[i], points[i + 1]);
      ctx.lineTo(1200, 800); ctx.closePath(); ctx.fill();
    }
    return canvas.toDataURL('image/png').split(',')[1];
  });
  const upload = page.getByLabel('上传背景图片', { exact: true });
  await upload.setInputFiles({ name: '合成山景.png', mimeType: 'image/png', buffer: Buffer.from(bitmap, 'base64') });
  await page.waitForFunction(() => window.editorAcceptance.settings.getState().value.backdrop.image?.startsWith('data:image/webp;base64,'));
  check('local image is decoded into a bounded durable bitmap', await page.evaluate(() => { const value = window.editorAcceptance.settings.getState().value.backdrop; return value.image.length <= 700000 && value.name === '合成山景.png'; }));
  await page.getByRole('combobox', { name: '阅读增强', exact: true }).selectOption('blur');
  await page.getByRole('slider', { name: '模糊强度', exact: true }).focus(); await page.keyboard.press('ArrowRight');
  check('local background layer leaves foreground sharp', await page.locator('.markdown-panes').evaluate(node => !!node.closest('.markdown-document').querySelector('.markdown-local-background-blur') && getComputedStyle(node.querySelector('.cm-content')).filter === 'none'));
  await page.getByRole('combobox', { name: '图片铺放', exact: true }).selectOption('contain');
  await page.getByRole('combobox', { name: '图片位置', exact: true }).selectOption('top');
  check('image fit and position reach CSS', await page.locator('.markdown-panes').evaluate(node => getComputedStyle(node.closest('.markdown-document'), '::before').backgroundSize === 'contain' && getComputedStyle(node.closest('.markdown-document'), '::before').backgroundPosition === '50% 0%'));
  await page.getByRole('combobox', { name: '图片铺放', exact: true }).selectOption('tile');
  check('tile mode repeats the image', await page.locator('.markdown-panes').evaluate(node => getComputedStyle(node.closest('.markdown-document'), '::before').backgroundRepeat === 'repeat'));
  await page.getByRole('combobox', { name: '图片铺放', exact: true }).selectOption('cover');
  await page.getByRole('combobox', { name: '图片位置', exact: true }).selectOption('center');
  await page.locator('summary').filter({ hasText: '更多调节' }).click();
  await page.getByRole('slider', { name: '饱和度', exact: true }).focus(); await page.keyboard.press('ArrowLeft');
  await page.getByRole('slider', { name: '亮度', exact: true }).focus(); await page.keyboard.press('ArrowRight');
  await page.getByRole('combobox', { name: '正文色调', exact: true }).selectOption('dark');
  check('advanced effects and text tone apply', await page.locator('.markdown-panes').evaluate(node => node.dataset.tone === 'dark' && getComputedStyle(node.closest('.markdown-document'), '::before').filter.includes('saturate(0.99)') && getComputedStyle(node.closest('.markdown-document'), '::before').filter.includes('brightness(1.01)')));
  await screenshot('appearance-image-light');
  const beforeFailure = await page.evaluate(() => window.editorAcceptance.settings.getState().value.backdrop.image);
  await upload.setInputFiles({ name: 'invalid.txt', mimeType: 'text/plain', buffer: Buffer.from('not an image') });
  await page.getByRole('alert').filter({ hasText: '请选择 PNG' }).waitFor();
  check('invalid files show an actionable error and retain the previous background', beforeFailure === await page.evaluate(() => window.editorAcceptance.settings.getState().value.backdrop.image));
  await screenshot('appearance-invalid-image');
  // Switching tabs remounts the importer, so a previous file failure does not pollute the next choice.
  await page.getByRole('tab', { name: '文字', exact: true }).click(); await page.getByRole('tab', { name: '背景', exact: true }).click();
  await page.getByRole('button', { name: '移除背景图片', exact: true }).click();
  check('remove really clears the durable bitmap', await page.evaluate(() => window.editorAcceptance.settings.getState().value.backdrop.image === null));
  await upload.setInputFiles({ name: '合成山景.png', mimeType: 'image/png', buffer: Buffer.from(bitmap, 'base64') });
  await page.waitForFunction(() => window.editorAcceptance.settings.getState().value.backdrop.image);
  await page.keyboard.press('Escape');
  check('Escape returns focus to the trigger', await page.getByRole('button', { name: '文字颜色', exact: true }).evaluate(node => document.activeElement === node));
  for (const label of ['即时编辑', '分栏', '阅读预览']) {
    await page.getByRole('button', { name: label, exact: true }).click();
    check('background persists in ' + label, await page.locator('.markdown-panes').getAttribute('data-backdrop') === 'image');
  }
  await open(); await page.getByRole('tab', { name: '文字', exact: true }).click();
  check('read-only preview disables text mutation while allowing background settings', await page.getByRole('button', { name: '应用颜色', exact: true }).isDisabled());
  await page.getByRole('tab', { name: '背景', exact: true }).click();
  await page.getByRole('combobox', { name: '阅读增强', exact: true }).selectOption('off');
  await screenshot('appearance-preview-light');
  await page.locator('summary').filter({ hasText: '更多调节' }).click();
  for (const theme of ['dark', 'light']) {
    await page.evaluate(theme => document.documentElement.dataset.theme = theme, theme);
    await page.getByRole('combobox', { name: '正文色调', exact: true }).selectOption('auto');
    await page.getByRole('combobox', { name: '阅读增强', exact: true }).selectOption('blur');
    for (const width of [1280, 560, 375]) {
      await page.setViewportSize({ width, height: 850 });
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      const box = await page.getByRole('dialog', { name: '文字与背景', exact: true }).boundingBox();
      check(`panel fits ${width}px ${theme}`, box.x >= 0 && box.y >= 0 && box.x + box.width <= width && box.y + box.height <= 850);
      await screenshot(`appearance-${theme}-${width}`);
    }
  }
  await page.setViewportSize({ width: 800, height: 400 });
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const landscape = await page.getByRole('dialog', { name: '文字与背景', exact: true }).boundingBox();
  check('panel remains reachable in a short landscape window', landscape.y >= 0 && landscape.y + landscape.height <= 400);
  await screenshot('appearance-landscape');
  await page.setViewportSize({ width: 1280, height: 850 });
  await page.getByRole('button', { name: '重置', exact: true }).click();
  check('reset removes the image and restores the theme', await page.evaluate(() => window.editorAcceptance.settings.getState().value.backdrop.image === null && !document.querySelector('.markdown-panes').hasAttribute('data-backdrop')));
  await page.keyboard.press('Escape');
  check('background operations preserve the editor instance and original source', await page.evaluate(original => window.appearanceView === window.editorAcceptance.view() && window.editorAcceptance.store.getState().draft.content.source === original, original));
  for (const inputMode of ['standard', 'compatible']) {
    await page.getByRole('button', { name: '源码', exact: true }).click();
    await page.evaluate(async inputMode => window.editorAcceptance.settings.getState().change({ inputMode }), inputMode);
    const input = page.getByRole('textbox', { name: '笔记正文', exact: true });
    await input.click(); await page.keyboard.press('Control+Home');
    await open(); await page.getByRole('tab', { name: '文字', exact: true }).click();
    await page.getByRole('button', { name: '红色', exact: true }).click();
    check(inputMode + ' no-selection color changes actual editor text without inserting a placeholder', await input.evaluate(node => getComputedStyle(node).color === 'rgb(255, 0, 0)') && await page.evaluate(original => window.editorAcceptance.store.getState().draft.content.source === original, original));
    await page.getByRole('button', { name: '阅读预览', exact: true }).click();
    await page.locator('.markdown-preview-body').waitFor();
    check(inputMode + ' default color reaches rendered reading text', await page.locator('.markdown-preview-body > p').first().evaluate(node => getComputedStyle(node).color === 'rgb(255, 0, 0)'));
    await open(); await page.getByRole('button', { name: '蓝色', exact: true }).click();
    check(inputMode + ' reading mode can change default color', await page.locator('.markdown-preview-body > p').first().evaluate(node => getComputedStyle(node).color === 'rgb(0, 0, 255)'));
    await screenshot('appearance-default-text-' + inputMode);
    await open(); await page.getByRole('button', { name: '默认颜色', exact: true }).click();
    check(inputMode + ' default text reset restores theme without changing source or editor', await page.evaluate(original => window.editorAcceptance.settings.getState().value.textColor === null && window.appearanceView === window.editorAcceptance.view() && window.editorAcceptance.store.getState().draft.content.source === original, original));
  }
  assert.ok(await page.getByRole('button', { name: '文字颜色', exact: true }).isEnabled());
}
