// Real input and per-frame geometry: status changes must not move the document.
export async function checkHeadingInput(page, check, shot) {
  const fixture = '---\ntitle: 合成标题输入\n---\n\n\n\n# 原有标题\n\n' + Array.from({ length: 40 }, (_, i) => `## 章节 ${i}\n\n正文段落。`).join('\n\n');
  await page.evaluate(async () => {
    const { settings } = window.editorAcceptance;
    const canvas = document.createElement('canvas'); canvas.width = 400; canvas.height = 400;
    const ctx = canvas.getContext('2d');
    for (let i = 0; i < 20; i++) { ctx.fillStyle = i % 2 ? '#d9c7ab' : '#314961'; ctx.fillRect(i * 20, 0, 20, 400); }
    await settings.getState().change({ readingEnhancement: { mode: 'glass' }, backdrop: { ...settings.getState().value.backdrop, kind: 'image', image: canvas.toDataURL('image/png'), name: 'synthetic.png' } });
  });
  const settled = () => page.waitForFunction(() => document.querySelector('.markdown-preview')?.getAttribute('aria-busy') === 'false');
  for (const inputMode of ['standard', 'compatible']) {
    for (const theme of ['light', 'dark']) {
      for (const width of [660, 680, 760]) {
        const label = `${inputMode}/${theme}/${width}`;
        await page.setViewportSize({ width, height: 690 });
        await page.evaluate(async ({ fixture, inputMode, theme }) => {
          document.documentElement.dataset.theme = theme;
          const { view, settings } = window.editorAcceptance;
          await settings.getState().change({ inputMode });
          const editor = view();
          editor.dispatch({ changes: { from: 0, to: editor.state.doc.length, insert: fixture }, selection: { anchor: fixture.indexOf('\n\n\n') + 2 } });
        }, { fixture, inputMode, theme });
        await settled(); await page.waitForTimeout(200);
        const input = page.getByRole('textbox', { name: '笔记正文', exact: true }); await input.focus();
        await page.evaluate(() => {
          const editor = window.editorAcceptance.view(), source = document.querySelector('.markdown-source'), preview = document.querySelector('.markdown-preview-pane');
          const probe = window.headingProbe = { editor, frames: [], running: true };
          const rect = el => { const r = el.getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; };
          const sample = () => {
            probe.frames.push({ panes: [rect(source), rect(preview)],
              statusHeight: document.querySelector('.preview-status').getBoundingClientRect().height,
              metadataTop: document.querySelector('.markdown-preview-body > :first-child').getBoundingClientRect().top,
              sourceTop: (document.querySelector('.markdown-native-input') ?? editor.scrollDOM).scrollTop,
              previewTop: preview.scrollTop,
              glass: [...document.querySelectorAll('.markdown-adaptive-glass > span')].map(el => el.style.cssText),
              busy: document.querySelector('.markdown-preview').getAttribute('aria-busy'),
            });
            if (probe.running) requestAnimationFrame(sample);
          }; sample();
        });
        await page.keyboard.type('#'); await settled(); await page.waitForTimeout(80);
        await shot(`${inputMode}-${theme}-${width}-hash`);
        await page.keyboard.type(' '); await page.keyboard.insertText('新标题'); await settled();
        check(`${label}: new heading renders`, await page.locator('.markdown-preview-body h1').first().textContent() === '新标题');
        // Let the typing undo group close before testing a separate deletion.
        await page.waitForTimeout(600);
        await page.keyboard.press('Backspace'); await settled();
        await page.keyboard.press('Control+z'); await settled(); await page.waitForTimeout(80);
        check(`${label}: undo restores heading`, await page.locator('.markdown-preview-body h1').first().textContent() === '新标题');
        const state = await page.evaluate(() => {
          const probe = window.headingProbe; probe.running = false;
          return { frames: probe.frames, sameEditor: probe.editor === window.editorAcceptance.view(), focused: document.activeElement.matches('.cm-content,.markdown-native-input') };
        });
        check(`${label}: pending and ready were both sampled`, state.frames.some(f => f.busy === 'true') && state.frames.some(f => f.busy === 'false'));
        for (const key of ['panes', 'statusHeight', 'metadataTop', 'sourceTop', 'previewTop', 'glass']) {
          check(`${label}: stable ${key}`, new Set(state.frames.map(f => JSON.stringify(f[key]))).size === 1);
        }
        check(`${label}: preserves editor and focus`, state.sameEditor && state.focused);
        await shot(`${inputMode}-${theme}-${width}-heading`);
      }
    }
  }
}
