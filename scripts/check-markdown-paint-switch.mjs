import assert from 'node:assert/strict';

export async function configurePaintSwitchNegativeControl(page) {
  if (!process.argv.includes('--cold-glass-negative-control')) return;
  await page.route('**/src/editor/cherry/AdaptiveGlass.tsx', async route => {
    const response = await route.fetch(), original = await response.text();
    const cached = 'lease?.thumbnail ?? null';
    assert.ok(original.includes(cached), 'Negative control must intercept cached material initialization');
    await route.fulfill({ response, body: original.replace(cached, 'null') });
  });
}

export async function checkPaintSwitch(page, check, shot) {
  const press = name => page.getByRole('button', { name, exact: true });
  const mask = page.locator('.markdown-local-background-blur mask path');
  await page.evaluate(async () => {
    const { settings } = window.editorAcceptance;
    const canvas = document.createElement('canvas'); canvas.width = 240; canvas.height = 120;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#edf2dd'; ctx.fillRect(0, 0, 120, 120);
    ctx.fillStyle = '#354957'; ctx.fillRect(120, 0, 120, 120);
    await settings.getState().change({ readingEnhancement: { mode: 'blur', strength: 12, spread: 6 },
      backdrop: { ...settings.getState().value.backdrop, kind: 'image', image: canvas.toDataURL() } });
  });
  for (const channel of ['standard', 'compatible']) {
    await page.evaluate(inputMode => window.editorAcceptance.settings.getState().change({ inputMode }), channel);
    for (const [key, name] of [['source', '源码'], ['split', '分栏'], ['preview', '阅读预览']]) {
      await press('即时编辑').click();
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      const sample = await press(name).evaluate(button => new Promise(resolve => requestAnimationFrame(() => {
        const path = document.querySelector('.markdown-local-background-blur mask path');
        const before = path.getAttribute('d');
        window.editorAcceptance.flushSync(() => button.click());
        resolve({ before, first: path.getAttribute('d'), mode: document.querySelector('.markdown-panes').dataset.mode });
      })));
      await shot(`first-paint-${channel}-${key}`);
      check(`${channel} to ${key}: blur mask changes with the new layout before paint`,
        sample.mode === key && sample.first && sample.first !== sample.before && !!await mask.getAttribute('d'));
    }
  }
  await page.evaluate(() => window.editorAcceptance.settings.getState().change({ readingEnhancement: { mode: 'glass' } }));
  const layer = page.locator('.markdown-adaptive-glass[data-status="adaptive"]');
  await layer.waitFor();
  await press('即时编辑').click();
  await shot('before-document-switch');
  const expected = await page.evaluate(() => window.editorAcceptance.otherSource);
  const first = await firstDocumentPaint(page, () => page.evaluate(() => window.editorAcceptance.openOther()));
  await layer.waitFor();
  await page.getByRole('heading', { name: 'Next document' }).waitFor();
  await shot('after-document-switch');
  check(`document switch: first commit has the new source and keeps the sampled material (${first?.appearance})`,
    first?.appearance === 'adaptive' && first.source === expected);
}

export async function firstDocumentPaint(page, switchDocument) {
  await page.evaluate(() => {
    const previous = document.querySelector('.cm-editor');
    const previousLayer = document.querySelector('.markdown-adaptive-glass');
    // Capture the replacement commit, before any async thumbnail callback or rAF.
    window.firstDocumentPaint = new Promise(resolve => {
      const observer = new MutationObserver(() => {
        const layer = document.querySelector('.markdown-adaptive-glass');
        const editor = document.querySelector('.cm-content');
        if (!layer || layer === previousLayer || !editor || editor.closest('.cm-editor') === previous) return;
        observer.disconnect(); clearTimeout(timer);
        resolve({ appearance: layer.dataset.status, source: editor.cmTile.root.view.state.doc.toString() });
      });
      observer.observe(document.querySelector('#root'), { childList: true, subtree: true });
      const timer = setTimeout(() => { observer.disconnect(); resolve(null); }, 5000);
    });
  });
  await switchDocument();
  return await page.evaluate(() => window.firstDocumentPaint);
}
