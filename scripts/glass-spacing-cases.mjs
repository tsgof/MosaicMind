import fs from 'node:fs';
import path from 'node:path';

export async function glassSpacingCases(page, check, out) {
  const button = name => page.getByRole('button', { name, exact: true });
  const settle = () => page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
  const measure = () => page.locator('.markdown-document').evaluate(host => {
    const root = host.getBoundingClientRect(), layout = host.querySelector('.markdown-editor-layout').getBoundingClientRect();
    return { top: layout.top - root.top, bottom: root.bottom - layout.bottom,
      panes: [...host.querySelectorAll('.markdown-source,.markdown-preview-pane')].filter(n => n.getBoundingClientRect().width).map(n => {
        const rect = n.getBoundingClientRect(), style = getComputedStyle(n);
        const glass = host.querySelector(`[data-region="${n.matches('.markdown-source') ? 'source' : 'preview'}"]`).getBoundingClientRect();
        return { width: rect.width, splitSource: n.matches('.markdown-panes[data-mode="split"] > .markdown-source'), left: parseFloat(style.marginLeft) + parseFloat(style.paddingLeft), right: parseFloat(style.marginRight),
          glassInside: glass.left >= rect.left - 1 && glass.right <= rect.right + 1 && Math.abs(glass.top - rect.top) < 1 && Math.abs(glass.bottom - rect.bottom) < 1 };
      }) };
  });
  if (process.argv.includes('--spacing-negative-control')) await page.addStyleTag({ content: '.cherry-markdown-panel .markdown-editor-layout{margin-block:32px 20px!important}.cherry-markdown-panel :is(.markdown-source,.markdown-preview-pane){margin-inline:16px!important}' });
  const records = [];
  // Same document, image and editor instance throughout resize and display changes.
  const original = await page.locator('.cm-content').evaluate(n => {
    const v = n.cmTile.root.view; window.spacingView = v;
    return { source: v.state.doc.toString(), selection: v.state.selection.toJSON() };
  });
  for (const [name, width, height] of [['small', 560, 400], ['medium', 1200, 850], ['large', 2560, 1800], ['larger', 3200, 2200]]) {
    await page.setViewportSize({ width, height });
    for (const display of ['源码', '分栏', '即时编辑', '阅读预览']) {
      if (await button(display).getAttribute('aria-pressed') !== 'true') await button(display).click();
      await settle();
      const result = await measure(); records.push({ name, display, ...result });
      check(`${name}/${display}: bounded outer spacing and aligned glass`, result.top >= 11.9 && result.top <= 48.1 && result.bottom >= 7.9 && result.bottom <= 32.1 && result.panes.every(p => p.left >= 7.9 && p.left <= 32.1 && Math.abs((p.splitSource ? 0 : p.left) - p.right) < .1 && p.glassInside && p.width > 80));
    }
    await page.screenshot({ path: path.join(out, `spacing-${name}.png`) });
  }
  fs.writeFileSync(path.join(out, 'spacing.json'), JSON.stringify(records, null, 2));
  const preview = name => records.find(r => r.name === name && r.display === '阅读预览');
  const small = preview('small'), medium = preview('medium'), large = preview('large'), larger = preview('larger');
  const smallSplit = records.find(r => r.name === 'small' && r.display === '分栏');
  check('small windows reach the minimum spacing', Math.abs(small.top - 12) < .1 && Math.abs(small.bottom - 8) < .1 && smallSplit.panes.every(p => Math.abs(p.left - 8) < .1));
  check('spacing grows with available window size', medium.top > small.top + 4 && medium.bottom > small.bottom + 3 && medium.panes[0].left > small.panes[0].left + 4);
  check('large windows cap spacing instead of growing indefinitely', Math.abs(large.top - 48) < .1 && Math.abs(large.bottom - 32) < .1 && Math.abs(large.panes[0].left - 32) < .1 && Math.abs(larger.top - large.top) < .1 && Math.abs(larger.panes[0].left - large.panes[0].left) < .1);
  const split = records.find(r => r.name === 'medium' && r.display === '分栏');
  check('split panes adapt their own horizontal spacing', split.panes.length === 2 && split.panes.every(p => p.left < medium.panes[0].left - 2));
  check('resize preserves editor instance, source and selection', await page.locator('.cm-content').evaluate((n, original) => {
    const v = n.cmTile.root.view;
    return v === window.spacingView && v.state.doc.toString() === original.source && JSON.stringify(v.state.selection.toJSON()) === JSON.stringify(original.selection);
  }, original));
  await page.setViewportSize({ width: 1200, height: 850 });
  await button('分栏').click(); await button('编辑外观').click();
  await page.getByRole('slider', { name: '分栏比例', exact: true }).focus();
  await page.getByRole('slider', { name: '分栏比例', exact: true }).press('Home');
  await button('编辑外观').click(); await settle();
  const unequal = await measure();
  check('unequal split panes each resolve spacing from their own width', unequal.panes.length === 2 && unequal.panes[1].left > unequal.panes[0].left + 4 && unequal.panes.every(p => p.glassInside));
  await page.screenshot({ path: path.join(out, 'spacing-unequal.png') });
  await button('编辑外观').click();
  const ratio = page.getByRole('slider', { name: '分栏比例', exact: true });
  await ratio.focus(); await ratio.press('Home'); for (let i = 0; i < 20; i++) await ratio.press('ArrowRight');
  await button('编辑外观').click(); await button('阅读预览').click();
  await page.setViewportSize({ width: 1440, height: 1000 }); await settle();
  const before = await measure();
  await button('文字颜色').click(); await page.getByRole('tab', { name: '背景', exact: true }).click();
  await page.getByRole('combobox', { name: '阅读增强', exact: true }).selectOption('off'); await page.keyboard.press('Escape'); await settle();
  const after = await page.locator('.markdown-editor-layout').boundingBox();
  const root = await page.locator('.markdown-document').boundingBox();
  check('turning glass off preserves the reading viewport', Math.abs(after.y - root.y - before.top) < .1 && Math.abs(root.y + root.height - after.y - after.height - before.bottom) < .1);
  await button('文字颜色').click(); await page.getByRole('tab', { name: '背景', exact: true }).click();
  await page.getByRole('combobox', { name: '阅读增强', exact: true }).selectOption('glass'); await page.keyboard.press('Escape');
  await page.locator('.markdown-preview-pane').evaluate(n => n.scrollTop = 0); await settle();
}
