import { selectMarkdownDisplay } from './select-markdown-display.mjs';

export async function checkLiveExitFrames(page, check, shot) {
  await page.evaluate(async () => {
    const { settings, view } = window.editorAcceptance;
    const canvas = document.createElement('canvas'); canvas.width = 240; canvas.height = 120;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#9ca6b4'; ctx.fillRect(0, 0, 120, 120);
    ctx.fillStyle = '#405e6d'; ctx.fillRect(120, 0, 120, 120);
    const v = view();
    v.dispatch({ changes: { from: 0, to: v.state.doc.length,
      insert: Array.from({ length: 48 }, (_, i) => `## Exit frame ${i}\n\n${'Paragraph for viewport measurement. '.repeat(4)}\n\n`).join('') }, selection: { anchor: 8 } });
    await settings.getState().change({ readingEnhancement: { mode: 'glass' },
      backdrop: { ...settings.getState().value.backdrop, kind: 'image', image: canvas.toDataURL() } });
  });
  await page.locator('.markdown-adaptive-glass[data-status="adaptive"]').waitFor();
  await page.getByRole('heading', { name: 'Exit frame 0', exact: true }).waitFor();
  for (const channel of ['standard', 'compatible']) {
    await page.evaluate(inputMode => window.editorAcceptance.settings.getState().change({ inputMode, sync: false }), channel);
    await verifyLiveExitFrames(page, check, shot, channel);
  }
}

export async function verifyLiveExitFrames(page, check, shot, channel) {
  const mode = name => selectMarkdownDisplay(page, name);
  const stats = () => page.evaluate(() => {
    const v = document.querySelector('.cm-content').cmTile.root.view;
    return JSON.stringify({ source: v.state.doc.toString(), selection: v.state.selection.toJSON() });
  });
  await page.evaluate(() => { window.exitFrameView = document.querySelector('.cm-content').cmTile.root.view; });
  const before = await stats();
  for (const [key, label] of [['source','源码'], ['split','分栏'], ['preview','阅读预览']]) {
    await mode('即时编辑');
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    await page.evaluate(key => {
      const panes = document.querySelector('.markdown-panes');
      window.exitPaintFrames = new Promise(resolve => {
        const frames = [];
        let elapsed = 0;
        const capture = () => {
          if (panes.dataset.mode === key) {
            const v = panes.querySelector('.cm-content').cmTile.root.view;
            const glass = [...document.querySelectorAll('.markdown-adaptive-glass > span')];
            const source = panes.querySelector('.markdown-source'), preview = panes.querySelector('.markdown-preview-pane');
            const matches = (region, pane) => {
              const r = region.getBoundingClientRect(), p = pane.getBoundingClientRect();
              return !p.width || !p.height ? region.hidden : !region.hidden && Math.abs(r.left - p.left - parseFloat(getComputedStyle(pane).paddingLeft)) < 1 &&
                Math.abs(r.top - p.top) < 1 && Math.abs(r.right - p.right) < 1 && Math.abs(r.bottom - p.bottom) < 1;
            };
            frames.push({ glass: matches(glass[0], source) && matches(glass[1], preview),
              live: v.dom.classList.contains('cm-live-markdown') || v.dom.classList.contains('cm-native-live'),
              preview: !!preview.querySelector('.markdown-preview-body h2') });
          }
          if (frames.length >= 5 || ++elapsed > 120) resolve(frames); else requestAnimationFrame(capture);
        };
        requestAnimationFrame(capture);
      });
    }, key);
    await mode(label);
    const frames = await page.evaluate(() => window.exitPaintFrames);
    await shot(`live-exit-${channel}-${key}`);
    check(`${channel} to ${key}: no stale glass, projection or empty preview at frame boundaries: ${JSON.stringify(frames)}`,
      frames.length === 5 && frames.every(frame => frame.glass && !frame.live && (key === 'source' || frame.preview)));
  }
  check(`${channel}: switches leave source, selection and editor instance untouched`, before === await stats() &&
    await page.evaluate(() => document.querySelector('.cm-content').cmTile.root.view === window.exitFrameView));
}
