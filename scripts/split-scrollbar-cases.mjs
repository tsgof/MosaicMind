import { openPageEditorOptions } from './page-appearance-controls.mjs';
import { selectMarkdownDisplay } from './select-markdown-display.mjs';
import path from 'node:path';
import fs from 'node:fs';

// Real native scrolling in the Cherry host, with synthetic text only.
export async function splitScrollbarCases(page, check, out, { imageReady = false } = {}) {
  const button = name => page.getByRole('button', { name, exact: true });
  const records = [];
  // Use a real image to expose misplaced glass edges or a painted divider.
  if (!imageReady) {
  const image = await page.evaluate(() => {
    const canvas = document.createElement('canvas'); canvas.width = 1200; canvas.height = 800;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#936b76'; ctx.fillRect(0, 0, 1200, 800);
    for (let x = 0; x < 1200; x += 80) {
      ctx.fillStyle = x % 160 ? '#d2b6a0' : '#535969';
      ctx.beginPath(); ctx.arc(x, 400, 220, 0, Math.PI * 2); ctx.fill();
    }
    return canvas.toDataURL().split(',')[1];
  });
  await button('页面与阅读').click();
  await button('图片').click();
  await page.getByLabel('上传背景图片', { exact: true }).setInputFiles({ name: 'split-axis-synthetic.png', mimeType: 'image/png', buffer: Buffer.from(image, 'base64') });
  await page.locator('.appearance-image-name').filter({ hasText: 'split-axis-synthetic.png' }).waitFor();
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => document.querySelector('.markdown-adaptive-glass')?.dataset.status === 'adaptive');
  }
  await selectMarkdownDisplay(page, '分栏');
  if (!imageReady) await page.locator('.cm-content').evaluate(n => {
    const view = n.cmTile.root.view;
    view.dispatch({ changes: { from: 0, to: view.state.doc.length,
      insert: Array.from({ length: 240 }, (_, i) => `第 ${i + 1} 行：分栏滚动定位验证。`).join('\n') } });
  });
  if (process.argv.includes('--split-scrollbar-negative-control')) {
    // Restore the reported asymmetric panes and full-height preview border.
    await page.addStyleTag({ content: `
      .cherry-markdown-panel .markdown-panes[data-mode="split"] > .markdown-source { margin-inline-end: 0; }
      .cherry-markdown-panel .markdown-panes[data-mode="split"] > .markdown-preview-pane {
        margin-inline-start: 0; padding-inline-start: clamp(8px, 2%, 32px); border-inline-start: 1px solid var(--border);
      }
    ` });
  }
  if (process.argv.includes('--split-divider-negative-control')) {
    await page.addStyleTag({ content: '.cherry-markdown-panel .markdown-panes[data-mode="split"] > .markdown-preview-pane { border-inline-start: 1px solid var(--border); }' });
  }
  if (process.argv.includes('--glass-scrollbar-negative-control')) {
    await page.addStyleTag({ content: '.markdown-adaptive-glass > span[data-region="preview"]{width:calc(100% - 24px)!important;max-width:80px!important}' });
  }
  if (process.argv.includes('--split-focus-negative-control')) {
    await page.addStyleTag({ content: '.markdown-panes[data-mode="split"] > .markdown-source::after { content: none !important; }' });
  }
  for (const theme of ['light', 'dark']) {
    await page.locator('html').evaluate((n, theme) => n.dataset.theme = theme, theme);
    for (const input of ['standard', 'compatible']) {
      await openPageEditorOptions(page);
      await page.getByRole('combobox', { name: '正文输入方式' }).selectOption(input);
      await button('页面与阅读').click();
      for (const [width, height, split] of [[1440, 1000, 50], [560, 700, 30], [2560, 1440, 50], [3200, 1800, 70]]) {
        await page.setViewportSize({ width, height });
        await openPageEditorOptions(page);
        const slider = page.getByRole('slider', { name: '分栏比例', exact: true });
        await slider.focus(); await slider.press('Home');
        for (let i = 30; i < split; i++) await slider.press('ArrowRight');
        await button('页面与阅读').click();
        await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
        const scroller = page.locator(input === 'compatible' ? '.markdown-source .markdown-native-input' : '.markdown-source .cm-scroller');
        const geometry = await scroller.evaluate(n => {
          const panes = n.closest('.markdown-panes'), preview = panes.querySelector('.markdown-preview-pane');
          const sourceBox = n.closest('.markdown-source').getBoundingClientRect();
          const previewBox = preview.getBoundingClientRect(), panesBox = panes.getBoundingClientRect();
          const handle = panes.querySelector('[role="separator"]').getBoundingClientRect();
          const glassWidths = Array.from(panes.closest('.markdown-document').querySelectorAll('.markdown-adaptive-glass > span'),
            node => node.getBoundingClientRect().width);
          return { sourceWidth: sourceBox.width, previewWidth: previewBox.width, glassWidths,
            leftGutter: sourceBox.left - panesBox.left, rightGutter: panesBox.right - previewBox.right,
            gap: previewBox.left - sourceBox.right, handleInGap: handle.left >= sourceBox.right && handle.right <= previewBox.left,
            handleCenter: (handle.left + handle.width / 2 - panesBox.left) / panesBox.width,
            borderWidth: parseFloat(getComputedStyle(preview).borderInlineStartWidth),
            overflow: n.scrollHeight > n.clientHeight, track: getComputedStyle(n, '::-webkit-scrollbar').width };
        });
        const label = `${theme}/${input}/${width}/${split}`;
        records.push({ label, ...geometry });
        fs.writeFileSync(path.join(out, 'split-scrollbar-geometry.json'), JSON.stringify(records, null, 2));
        if (split === 50) check(`${label}: visible panes are equal at 50/50`, Math.abs(geometry.sourceWidth - geometry.previewWidth) < 1 && geometry.glassWidths.length === 2 &&
          Math.abs(geometry.glassWidths[0] - geometry.glassWidths[1]) < 1);
        else check(`${label}: custom ratio changes visible widths`, split < 50 ? geometry.sourceWidth < geometry.previewWidth : geometry.sourceWidth > geometry.previewWidth);
        check(`${label}: borderless gutter contains the handle without overlapping either scroll viewport`,
          geometry.borderWidth === 0 && geometry.gap >= 15.9 && Math.abs(geometry.gap - geometry.leftGutter - geometry.rightGutter) < 1 &&
          geometry.handleInGap && Math.abs(geometry.handleCenter - split / 100) < .001 && geometry.overflow && geometry.track === '7px');
        const material = await page.locator('.markdown-panes').evaluate((panes, input) => {
          const host = panes.closest('.markdown-document');
          return ['source', 'preview'].map(region => {
            const target = panes.querySelector(region === 'source' ? (input === 'compatible' ? '.markdown-source .markdown-native-input' : '.markdown-source .cm-scroller') : '.markdown-preview-pane');
            const glass = host.querySelector(`[data-region="${region}"]`).getBoundingClientRect();
            const rect = target.getBoundingClientRect(), style = getComputedStyle(target, '::-webkit-scrollbar-track');
            return { region, left: glass.left - rect.left, gap: glass.right - rect.right, top: glass.top - rect.top, bottom: glass.bottom - rect.bottom,
              inset: parseFloat(style.marginTop), width: getComputedStyle(target, '::-webkit-scrollbar').width };
          });
        }, input);
        records[records.length - 1].material = material;
        fs.writeFileSync(path.join(out, 'split-scrollbar-geometry.json'), JSON.stringify(records, null, 2));
        check(`${label}: both native scroll tracks sit inside matching glass edges with rounded-end clearance`, material.every(m => Math.abs(m.left) < 1 && Math.abs(m.gap) < 1 && Math.abs(m.top) < 1 && Math.abs(m.bottom) < 1 && m.inset === 12 && m.width === '7px'));
        const preview = page.locator('.markdown-preview-pane');
        if (width === 1440) {
          const handle = page.getByRole('separator', { name: '调整分栏比例' });
          await preview.focus();
          await page.keyboard.press('Shift+Tab');
          check(`${label}: focused splitter shows a short grip, not a full-height line`, await handle.evaluate(node => {
            const grip = getComputedStyle(node, '::after'), height = parseFloat(grip.height);
            return node === document.activeElement && grip.content !== 'none' && height > 0 && height <= 40 &&
              grip.borderBlockStartWidth !== '0px' && getComputedStyle(node).outlineStyle === 'none';
          }));
        }
        if ([560, 2560].includes(width)) {
          const sourceInput = input === 'compatible' ? scroller : scroller.locator('.cm-content');
          const measure = () => preview.evaluate(pane => {
            const r = pane.getBoundingClientRect();
            const marker = getComputedStyle(pane.parentElement.querySelector('.markdown-source'), '::after');
            const cue = marker.content !== 'none' && marker.borderTopWidth === '2px' && marker.borderLeftWidth === '0px';
            const input = pane.parentElement.querySelector('.markdown-source :is(.markdown-native-input,.cm-scroller)');
            return { cue, x: r.x, y: r.y, width: r.width, scroll: pane.scrollTop, sourceScroll: input.scrollTop };
          });
          const focus = target => target.evaluate(node => node.focus({ preventScroll: true }));
          await scroller.evaluate(node => node.scrollTop = 0);
          await preview.evaluate(node => node.scrollTop = 0);
          await focus(preview);
          await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
          const idle = await measure();
          await focus(sourceInput);
          const focused = await measure();
          records.at(-1).focus = { idle, focused };
          fs.writeFileSync(path.join(out, 'split-scrollbar-geometry.json'), JSON.stringify(records, null, 2));
          check(`${label}: source focus shows an in-pane cue without moving panes or scroll`, focused.cue && !idle.cue &&
            ['x', 'y', 'width', 'scroll', 'sourceScroll'].every(key => focused[key] === idle[key]));
          await focus(preview);
          check(`${label}: preview focus clears the source cue`, (await measure()).cue === idle.cue);
          if (width === 2560) {
            await page.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' });
            await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
            await focus(preview);
            const forcedIdle = await measure();
            await focus(sourceInput);
            await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
            check(`${label}: system high contrast retains the in-pane focus cue`, (await measure()).cue && !forcedIdle.cue);
            await page.screenshot({ path: path.join(out, `split-focus-forced-${theme}-${input}.png`) });
            await page.emulateMedia({ forcedColors: null, reducedMotion: null });
            await focus(preview);
          }
        }
        await scroller.evaluate(n => n.scrollTop = 0);
        await scroller.hover(); await page.mouse.wheel(0, 420);
        await page.waitForFunction(selector => document.querySelector(selector).scrollTop > 0,
          input === 'compatible' ? '.markdown-source .markdown-native-input' : '.markdown-source .cm-scroller');
        check(`${label}: wheel scrolls the left text`, await scroller.evaluate(n => n.scrollTop > 0));
        await preview.evaluate(n => n.scrollTop = 0);
        await preview.hover(); await page.mouse.wheel(0, 420);
        await page.waitForFunction(() => document.querySelector('.markdown-preview-pane').scrollTop > 0);
        check(`${label}: wheel scrolls the preview inside glass`, await preview.evaluate(n => n.scrollTop > 0));
        await page.screenshot({ path: path.join(out, `split-scrollbar-${theme}-${input}-${width}.png`) });
        if (width === 2560) {
          const edge = await page.locator('.markdown-preview-pane').boundingBox();
          await page.screenshot({ path: path.join(out, `split-divider-${theme}-${input}.png`),
            clip: { x: Math.floor(edge.x - 60), y: Math.floor(edge.y), width: 120, height: 300 } });
        }
      }
    }
  }
}
