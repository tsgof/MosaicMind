export async function watchWorkspaceViewport(page, act) {
  await page.evaluate(() => {
    const root = document.scrollingElement, shell = document.querySelector('.app-shell');
    let count = 0, first;
    let id = 0;
    const sample = () => {
      const overflow = { height: root.scrollHeight - root.clientHeight, width: root.scrollWidth - root.clientWidth,
        bodyHeight: document.body.scrollHeight - innerHeight, bodyWidth: document.body.scrollWidth - innerWidth,
        gutter: innerWidth - root.clientWidth, y: scrollY, x: scrollX };
      if (Object.values(overflow).some(value => value > 0)) {
        count++;
        first ??= { ...overflow,
          mode: document.querySelector('.markdown-panes')?.dataset.mode, shell: shell.getBoundingClientRect().toJSON(),
          overflowNodes: [...document.querySelectorAll('body *')].filter(node => {
            const rect = node.getBoundingClientRect();
            return rect.width && rect.height && (rect.bottom > innerHeight + 1 || rect.right > innerWidth + 1) &&
              !node.closest('.markdown-source,.markdown-preview-pane,.note-list,.quick-navigation-items');
          }).slice(0, 16).map(node => `${node.tagName}.${node.getAttribute('class')}: ${Math.round(node.getBoundingClientRect().bottom)}`),
        };
      }
    };
    const loop = () => { sample(); id = requestAnimationFrame(loop); };
    const observer = new MutationObserver(sample);
    observer.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class', 'style', 'data-mode', 'hidden'] });
    loop();
    window.stopWorkspaceViewport = () => { observer.disconnect(); cancelAnimationFrame(id); return { count, first }; };
  });
  let result;
  try {
    await act();
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  } finally {
    result = await page.evaluate(() => window.stopWorkspaceViewport());
  }
  return result;
}

export async function checkWorkspaceViewport(page, check, shot) {
  const button = name => page.getByRole('button', { name, exact: true });
  const mode = name => page.getByRole('group', { name: 'Markdown 显示方式' }).getByRole('button', { name, exact: true });
  await page.evaluate(async () => {
    const { settings } = window.editorAcceptance;
    const canvas = document.createElement('canvas'); canvas.width = 12; canvas.height = 12;
    const ctx = canvas.getContext('2d'); ctx.fillStyle = '#b8a2bd'; ctx.fillRect(0, 0, 12, 12);
    await settings.getState().change({ readingEnhancement: { mode: 'glass' },
      backdrop: { ...settings.getState().value.backdrop, kind: 'image', image: canvas.toDataURL() } });
  });
  await page.getByRole('heading', { name: '编辑器', exact: true }).waitFor();
  if (process.argv.includes('--viewport-negative-control')) await page.addStyleTag({ content: `
    body:has(> #root > .app-shell) { overflow: visible; }
    .app-shell { position: static; min-height: 460px; overflow: visible; }
  ` });
  const checks = [];
  for (const [width, height] of [[1280, 820], [1100, 690], [780, 560], [1100, 440]]) {
    await page.setViewportSize({ width, height });
    for (const channel of ['standard', 'compatible']) {
      await page.evaluate(inputMode => window.editorAcceptance.settings.getState().change({ inputMode }), channel);
      for (const target of ['源码', '分栏', '阅读预览']) {
        await mode('即时编辑').click();
        const edit = page.getByRole('textbox', { name: '笔记正文' });
        await edit.focus();
        await page.keyboard.press('Control+End');
        const frames = await watchWorkspaceViewport(page, () => mode(target).click());
        checks.push([`${width}x${height} ${channel} to ${target}`, frames]);
      }
      if (width < 1050 && await button('隐藏导航').isVisible()) await button('隐藏导航').click();
      await mode('分栏').click();
      const sourcePane = page.locator('.markdown-source');
      const directNative = sourcePane.locator('.cm-editor:not(.cm-native-live) .markdown-native-input');
      const sourceScroll = await directNative.count() ? directNative : sourcePane.locator('.cm-scroller');
      await sourceScroll.hover();
      const scrolled = await watchWorkspaceViewport(page, async () => {
        await page.mouse.wheel(0, 680);
        await page.waitForFunction(() => {
          const source = document.querySelector('.markdown-source');
          return (source.querySelector('.cm-editor:not(.cm-native-live) .markdown-native-input') ?? source.querySelector('.cm-scroller')).scrollTop > 100;
        });
      });
      checks.push([`${width}x${height} ${channel} scroll source`, scrolled]);
      const preview = page.locator('.markdown-preview-pane');
      await preview.hover();
      const previewScroll = await watchWorkspaceViewport(page, async () => {
        await page.mouse.wheel(0, 600);
        await page.waitForFunction(() => document.querySelector('.markdown-preview-pane').scrollTop > 100);
      });
      checks.push([`${width}x${height} ${channel} scroll preview`, previewScroll]);
      await mode('即时编辑').click();
      if (await button('显示导航').isVisible()) await button('显示导航').click();
      await page.locator('.note-list-item').filter({ hasText: '另一篇合成文档' }).waitFor();
      for (const title of ['另一篇合成文档', 'Cherry Markdown · 合成文档']) {
        const frames = await watchWorkspaceViewport(page, async () => {
          await page.locator('.note-list-item').filter({ hasText: title }).click();
          await page.locator('.note-list-item.selected').filter({ hasText: title }).waitFor();
        });
        checks.push([`${width}x${height} ${channel} open ${title}`, frames]);
      }
      await shot(`viewport-${width}-${channel}`);
    }
  }
  for (const [label, frames] of checks) check(`${label}: window must not scroll ${JSON.stringify(frames.first ?? '')}`, frames.count === 0);
}
