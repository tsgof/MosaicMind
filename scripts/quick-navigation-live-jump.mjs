export const liveJumpFixture = source => `${source}

## Far jump start

` +
  Array.from({ length: 110 }, (_, i) => `Wrapped row ${i}: ${'跨远距离跳转并保留可见正文。'.repeat(14)}`).join('\n') +
  '\n\n## Far jump after\n\nFar jump final visible paragraph.';

export async function checkLiveNavigationJump(page, check, shot) {
  await page.evaluate(async () => {
    const { settings } = window.editorAcceptance;
    const c = document.createElement('canvas'); c.width = 24; c.height = 24;
    const ctx = c.getContext('2d'); ctx.fillStyle = '#9ba4b1'; ctx.fillRect(0, 0, 24, 24);
    await settings.getState().change({ readingEnhancement: { mode: 'glass' }, sync: false,
      backdrop: { ...settings.getState().value.backdrop, kind: 'image', image: c.toDataURL() } });
  });
  await page.locator('.markdown-adaptive-glass[data-status="adaptive"]').waitFor();
  await verifyLiveJump(page, check, shot, inputMode => page.evaluate(inputMode => window.editorAcceptance.settings.getState().change({ inputMode }), inputMode));
  const located = await page.evaluate(async () => {
    const { mcp } = window.editorAcceptance;
    const call = async input => (await mcp.handle({ jsonrpc: '2.0', id: crypto.randomUUID(), method: 'tools/call',
      params: { name: 'markdown_navigation_v1', arguments: input } })).result.structuredContent;
    const query = await call({ action: 'query' });
    const entry = query.entries.find(entry => entry.text.includes('相对路径链接'));
    return entry && (await call({ action: 'locate', snapshot: query.snapshot, entryId: entry.id })).state === 'located';
  });
  await page.waitForFunction(() => {
    const view = document.querySelector('.cm-content').cmTile.root.view, pos = view.state.selection.main.head;
    const target = view.coordsAtPos(pos, 1), clip = view.scrollDOM.getBoundingClientRect();
    return view.state.doc.lineAt(pos).text.includes('相对路径链接') && target && target.top >= clip.top - 2 && target.bottom < clip.bottom;
  });
  check('markdown_navigation_v1 reaches the same visible live target', located);
}

export async function verifyLiveJump(page, check, shot, setChannel) {
  const fault = process.argv.includes('--live-jump-stale-scroll');
  const rail = page.locator('.quick-navigation-items');
  for (const channel of ['compatible', 'standard']) {
    await setChannel(channel);
    await page.getByRole('button', { name: '即时编辑', exact: true }).click();
    for (const [i, text] of ['相对路径链接', 'Setext 一级标题', '相对路径链接', '9. 表格', 'Wrapped row 0', 'Far jump final visible paragraph', '相对路径链接', '9. 表格'].entries()) {
      const row = rail.locator('button').filter({ hasText: text }).first();
      if (i === 7) {
        await page.getByRole('textbox', { name: '笔记正文' }).press('Control+a');
        await page.waitForFunction(() => {
          const view = document.querySelector('.cm-content').cmTile.root.view;
          return view.state.selection.main.from === 0 && view.state.selection.main.to === view.state.doc.length;
        });
      }
      await row.scrollIntoViewIfNeeded();
      if (i === 0) {
        await row.hover();
        await page.getByRole('dialog', { name: '段落摘要' }).waitFor();
      }
      const injected = fault && channel === 'standard' && i === 1;
      await page.evaluate(({ expected, injected }) => {
        const v = document.querySelector('.cm-content').cmTile.root.view, pane = v.scrollDOM;
        if (injected) {
          // Simulate a consumed/missed first scroll effect, retaining the actual selection transaction.
          const dispatch = v.dispatch;
          v.dispatch = (...args) => {
            if (args.length === 1 && args[0]?.selection && args[0]?.scrollIntoView) {
              v.dispatch = dispatch;
              window.skippedLiveScroll = true;
              dispatch({ ...args[0], effects: [], scrollIntoView: false });
            } else dispatch(...args);
          };
        }
        window.liveJumpFrames = new Promise(resolve => {
          const frames = [];
          let elapsed = 0;
          const sample = () => {
            const line = v.state.doc.lineAt(v.state.selection.main.head);
            if (line.text.includes(expected)) {
              const clip = pane.getBoundingClientRect(), input = pane.querySelector('textarea');
              const pos = input ? null : v.coordsAtPos(line.from, 1);
              const y = input?.getBoundingClientRect() ?? pos;
              const visible = !!y && y.bottom > clip.top + 1 && y.top < clip.bottom - 1;
              const paintable = visible || [...pane.querySelectorAll('.cm-line')].some(node => {
                const box = node.getBoundingClientRect();
                return node.textContent.trim() && box.bottom > clip.top + 1 && box.top < clip.bottom - 1;
              });
              frames.push({ visible, paintable, top: pane.scrollTop, y: y?.top, bottom: y?.bottom,
                viewport: v.viewport, slot: v.dom.style.getPropertyValue('--native-live-height') });
            }
            if (frames.length >= 10 || ++elapsed >= 120) resolve(frames); else requestAnimationFrame(sample);
          };
          requestAnimationFrame(sample);
        });
      }, { expected: text, injected });
      if (i === 0) await page.getByRole('dialog', { name: '段落摘要' }).getByRole('button', { name: '定位此处' }).click();
      else await row.click();
      const frames = await page.evaluate(() => window.liveJumpFrames);
      await shot(`live-jump-${channel}-${i}`);
      if (i === 0) {
        await page.mouse.move(1100, 10);
        await page.keyboard.press('Escape');
        await page.getByRole('dialog', { name: '段落摘要' }).waitFor({ state: 'hidden' });
        const clean = await shot(`live-jump-${channel}-painted`);
        check(`${channel}: target glyphs actually paint over glass`, await targetInk(page, clean));
      }
      const passed = frames.length === 10 && frames.slice(-5).every(f => f.visible) &&
        (injected || frames.every(f => f.paintable)) &&
        (!injected || await page.evaluate(() => window.skippedLiveScroll === true));
      check(`${channel}/${text}: target visible${passed ? '' : ' ' + JSON.stringify(frames)}`, passed);
      await page.mouse.move(1100, 10);
      await page.keyboard.press('Escape');
    }
  }
}

async function targetInk(page, png) {
  return page.evaluate(async png => {
    const view = document.querySelector('.cm-content').cmTile.root.view, pane = view.scrollDOM;
    const input = pane.querySelector('textarea');
    const pos = view.state.selection.main.head;
    const rect = input?.getBoundingClientRect() ?? view.coordsAtPos(pos, 1);
    if (!rect) return false;
    const bounds = pane.getBoundingClientRect();
    const image = new Image(); image.src = `data:image/png;base64,${png}`; await image.decode();
    const canvas = document.createElement('canvas'); canvas.width = image.width; canvas.height = image.height;
    const ctx = canvas.getContext('2d'); ctx.drawImage(image, 0, 0);
    const scale = image.width / innerWidth;
    const x = Math.ceil(Math.max(bounds.left, rect.left) * scale), y = Math.ceil(Math.max(bounds.top, rect.top) * scale);
    const right = Math.floor(Math.min(bounds.right, rect.left + 110) * scale), bottom = Math.floor(Math.min(bounds.bottom, rect.bottom) * scale);
    if (right <= x || bottom <= y) return false;
    const pixels = ctx.getImageData(x, y, right - x, bottom - y).data;
    const dom = view.domAtPos(pos).node;
    ctx.fillStyle = getComputedStyle(input ?? (dom instanceof Element ? dom : dom.parentElement)).color;
    ctx.fillRect(0, 0, 1, 1);
    const rgb = ctx.getImageData(0, 0, 1, 1).data;
    let ink = 0;
    for (let i = 0; i < pixels.length; i += 4) {
      if (Math.abs(pixels[i] - rgb[0]) + Math.abs(pixels[i + 1] - rgb[1]) + Math.abs(pixels[i + 2] - rgb[2]) < 50) ink++;
    }
    return ink >= 15;
  }, png.toString('base64'));
}
