import { openPageEditorOptions } from './page-appearance-controls.mjs';
import fs from 'node:fs';
import path from 'node:path';

async function checkFlatRailContrast(page, check, out) {
  const rail = page.locator('.quick-navigation');
  await rail.waitFor();
  const previousPaint = await page.addStyleTag({ content: '.quick-navigation { --quick-rail-paint: initial !important; }' });
  for (const [theme, width] of [['light', 1440], ['dark', 560]]) {
    await page.setViewportSize({ width, height: 900 });
    await page.locator('html').evaluate((root, theme) => { root.dataset.theme = theme; }, theme);
    const sample = async label => {
      const box = await rail.boundingBox();
      const bytes = await page.screenshot({ path: path.join(out, `rail-flat-${theme}-${label}.png`), scale: 'css' });
      return page.evaluate(async ({ bytes, box }) => {
        const image = new Image(); image.src = 'data:image/png;base64,' + bytes; await image.decode();
        const canvas = document.createElement('canvas'); canvas.width = image.width; canvas.height = image.height;
        const ctx = canvas.getContext('2d'); ctx.drawImage(image, 0, 0);
        const y = Math.round(box.y + box.height) - 12;
        const luminance = x => {
          const [r, g, b] = ctx.getImageData(Math.round(x), y, 1, 1).data;
          return .2126 * r + .7152 * g + .0722 * b;
        };
        return { rail: luminance(box.x + 29), paper: luminance(box.x + box.width + 4) };
      }, { bytes: bytes.toString('base64'), box });
    };
    await previousPaint.evaluate(node => { node.disabled = true; });
    const after = await sample('after');
    await previousPaint.evaluate(node => { node.disabled = false; });
    const before = await sample('before');
    const signed = (after.rail - after.paper) * (theme === 'light' ? -1 : 1);
    const added = Math.abs(after.rail - before.rail);
    check(`${theme} flat rail subtly separates from the unchanged paper (${signed.toFixed(1)}, changed ${added.toFixed(1)})`,
      before.paper === after.paper && signed >= 6 && signed <= 22 && added >= 5);
  }
  await previousPaint.evaluate(node => node.remove());
  await page.setViewportSize({ width: 1440, height: 1000 });
}

export async function navigationBackgroundCases(page, check, out) {
  const button = name => page.getByRole('button', { name, exact: true });
  const settle = () => page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
  const images = await page.evaluate(() => ['#e53448', '#274fde'].map((color, index) => {
    const canvas = document.createElement('canvas'); canvas.width = 1200; canvas.height = 800;
    const ctx = canvas.getContext('2d'); ctx.fillStyle = color; ctx.fillRect(0, 0, 1200, 800);
    ctx.fillStyle = index ? '#64dfe0' : '#edc87f'; for (let y = 0; y < 800; y += 80) ctx.fillRect(0, y, 1200, 12);
    return canvas.toDataURL();
  }));
  await page.evaluate(async () => {
    const a = window.editorAcceptance;
    await a.settings.getState().change({ imageTheme: { enabled: false, seed: null }, sync: false });
    const view = a.view(); window.navigationBackgroundView = view;
    view.dispatch({ changes: { from: 0, to: view.state.doc.length,
      insert: Array.from({ length: 100 }, (_, i) => `## 第${i + 1}节\n\n导航背景检查第${i + 1}段。`).join('\n\n') } });
  });
  await checkFlatRailContrast(page, check, out);
  if (process.argv.includes('--navigation-background-negative-control')) {
    await page.addStyleTag({ content: '.quick-navigation::before{background:var(--surface)!important}' });
  }
  if (process.argv.includes('--navigation-blur-negative-control')) {
    await page.addStyleTag({ content: '.quick-navigation::before{backdrop-filter:none!important}' });
  }
  const records = [];
  const pair = async label => {
    const samples = [];
    const compact = await page.locator('.quick-navigation').getAttribute('data-expanded') === 'false';
    for (let i = 0; i < 2; i++) {
      await page.evaluate(async image => {
        const settings = window.editorAcceptance.settings;
        await settings.getState().change({ backdrop: { ...settings.getState().value.backdrop,
          kind: 'image', image, name: 'synthetic-navigation.png', tone: 'auto', blur: 0, tint: 0 },
          readingEnhancement: { ...settings.getState().value.readingEnhancement, mode: 'glass' } });
      }, images[i]);
      await page.waitForFunction(() => document.querySelector('.markdown-adaptive-glass')?.dataset.status === 'adaptive');
      await page.mouse.move(1300, 0);
      // Compare settled marks, including their delayed hover dismissal, rather
      // than sampling two different frames of the 120ms feedback transition.
      await page.waitForTimeout(350); await settle();
      const box = await page.locator('.markdown-document').boundingBox();
      const rail = await page.locator('.quick-navigation').boundingBox();
      const bytes = await page.locator('.markdown-document').screenshot();
      fs.writeFileSync(path.join(out, `navigation-background-${label}-${i}.png`), bytes);
      samples.push({ bytes: bytes.toString('base64'), width: Math.round(rail.width), left: Math.round(rail.x - box.x) });
    }
    const pixels = await page.evaluate(async samples => {
      const decode = async s => {
        const img = new Image(); img.src = 'data:image/png;base64,' + s.bytes; await img.decode();
        const canvas = document.createElement('canvas'); canvas.width = img.width; canvas.height = img.height;
        const ctx = canvas.getContext('2d'); ctx.drawImage(img, 0, 0);
        return { data: ctx.getImageData(0, 0, img.width, img.height).data, width: img.width, height: img.height };
      };
      const [a, b] = await Promise.all(samples.map(decode));
      let railChanged = 0, bodyChanged = 0, railCount = 0, railDifference = 0;
      for (let y = 1; y < a.height - 1; y++) for (let x = samples[0].left + 1; x < samples[0].left + samples[0].width - 1; x++) {
        const k = (y * a.width + x) * 4; railCount++;
        if ([0, 1, 2].some(c => a.data[k + c] !== b.data[k + c])) railChanged++;
        railDifference += Math.max(...[0, 1, 2].map(c => Math.abs(a.data[k + c] - b.data[k + c])));
      }
      // Clear space above the body remains the actual original image, not a
      // replacement surface or a shifted/scaled copy of the image.
      for (let x = samples[0].left + samples[0].width + 12; x < a.width - 4; x++) {
        const k = (3 * a.width + x) * 4;
        if ([0, 1, 2].some(c => Math.abs(a.data[k + c] - b.data[k + c]) > 20)) bodyChanged++;
      }
      return { railChanged, railCount, bodyChanged, meanDifference: railDifference / railCount };
    }, samples);
    records.push({ label, ...pixels });
    fs.writeFileSync(path.join(out, 'navigation-background-pixels.json'), JSON.stringify(records, null, 2));
    check(`${label}: ${compact ? 'compact glass visibly transmits the image' : 'expanded page excludes the image'}`,
      pixels.railCount > 1000 && (compact ? pixels.railChanged > pixels.railCount * .85 && pixels.meanDifference > 100 : pixels.railChanged === 0));
    check(`${label}: body still displays the changed image`, pixels.bodyChanged > 100);
  };
  for (const theme of ['light', 'dark']) {
    await page.locator('html').evaluate((n, theme) => n.dataset.theme = theme, theme);
    for (const inputMode of ['standard', 'compatible']) {
      await openPageEditorOptions(page); await page.getByRole('combobox', { name: '正文输入方式' }).selectOption(inputMode); await button('页面与阅读').click();
      for (const mode of ['源码', '分栏', '即时编辑', '阅读预览']) {
        if (await button(mode).getAttribute('aria-pressed') !== 'true') await button(mode).click();
        await pair(`${theme}-${inputMode}-${mode}`);
      }
    }
  }
  for (const width of [560, 2560]) {
    await page.setViewportSize({ width, height: 1000 });
    await pair(`${width}-collapsed`);
    await button('展开文档目录').click(); await pair(`${width}-expanded`); await button('收起文档目录').click();
    await button('查看书签').click(); await pair(`${width}-bookmarks`); await button('收起书签').click();
  }
  // Remove just the rail blur and compare real pixels at the same image and
  // coordinates. A transparent or opaque substitute must not pass as glass.
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.mouse.move(1300, 0); await page.waitForTimeout(350); await settle();
  const glass = await page.locator('.markdown-document').screenshot();
  const noBlur = await page.addStyleTag({ content: '.quick-navigation::before{backdrop-filter:none!important}' });
  await settle();
  const sharp = await page.locator('.markdown-document').screenshot();
  await noBlur.evaluate(n => n.remove()); await settle();
  const blurPixels = await page.evaluate(async ([glass, sharp]) => {
    const decode = async bytes => {
      const img = new Image(); img.src = 'data:image/png;base64,' + bytes; await img.decode();
      const canvas = document.createElement('canvas'); canvas.width = img.width; canvas.height = img.height;
      const ctx = canvas.getContext('2d'); ctx.drawImage(img, 0, 0);
      return { data: ctx.getImageData(0, 0, img.width, img.height).data, width: img.width, height: img.height };
    };
    const [a, b] = await Promise.all([glass, sharp].map(decode));
    let softened = 0, bodyChanged = 0;
    for (let y = 150; y < a.height - 20; y++) for (let x = 24; x < a.width - 10; x++) {
      const k = (y * a.width + x) * 4;
      if ([0, 1, 2].some(c => Math.abs(a.data[k + c] - b.data[k + c]) > 3)) {
        if (x < 30) softened++; else if (x > 40) bodyChanged++;
      }
    }
    return { softened, bodyChanged };
  }, [glass, sharp].map(bytes => bytes.toString('base64')));
  fs.writeFileSync(path.join(out, 'rail-glass.png'), glass);
  fs.writeFileSync(path.join(out, 'rail-without-blur.png'), sharp);
  fs.writeFileSync(path.join(out, 'rail-blur-pixels.json'), JSON.stringify(blurPixels, null, 2));
  check('rail glass softens real background details', blurPixels.softened > 100);
  check('rail blur leaves body image pixels unchanged', blurPixels.bodyChanged === 0);
  await page.emulateMedia({ forcedColors: 'active' });
  check('high contrast replaces compact glass with the system surface', await page.locator('.quick-navigation').evaluate(n =>
    getComputedStyle(n, '::before').backdropFilter === 'none' && getComputedStyle(n, '::before').backgroundColor === getComputedStyle(n).backgroundColor));
  await page.emulateMedia({ forcedColors: 'none' });
  check('background changes retain the same editor and synthetic source', await page.evaluate(() => {
    const view = window.editorAcceptance.view();
    return view === window.navigationBackgroundView && view.state.doc.toString().includes('导航背景检查第100段。');
  }));
}
