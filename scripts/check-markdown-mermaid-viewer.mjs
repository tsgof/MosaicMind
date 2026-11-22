import assert from 'node:assert/strict';
import { selectMarkdownDisplay } from './select-markdown-display.mjs';

export const mermaidFixture = fixture => (fixture + '\n> ~~~mermaid\n> this is not a diagram\n> ~~~\n').replaceAll('\n', '\r\n');

export async function configureMermaidNegativeControls(page) {
  if (process.argv.includes('--mermaid-caret-negative-control')) await page.route('**/src/editor/cherry/useCherryController.tsx', async route => {
    const response = await route.fetch(), body = await response.text();
    const marker = 'scrollIntoView: revealSource';
    assert.ok(body.includes(marker), 'Negative control must intercept the compatible input reveal transaction');
    await route.fulfill({ response, body: body.replace(marker, 'scrollIntoView: false') });
  });
  if (!process.argv.includes('--mermaid-zoom-negative-control')) return;
  await page.route('**/src/editor/MermaidViewer.tsx', async route => {
    const response = await route.fetch(), body = await response.text();
    const marker = 'expanded ? "200%" : "100%"';
    assert.ok(body.includes(marker), 'Negative control must intercept viewer zoom rendering');
    await route.fulfill({ response, body: body.replace(marker, '"100%"') });
  });
}

export async function checkMarkdownMermaidViewer(page, check, screenshot) {
  const diagrams = page.locator('.markdown-preview-body .markdown-mermaid');
  const good = diagrams.first(), bad = diagrams.last();
  const zoom = good.getByRole('button', { name: '放大图表' });
  const returnSource = diagram => diagram.getByRole('button', { name: '返回 Mermaid 源码' });
  const dialog = page.getByRole('dialog', { name: 'Mermaid 图表' });
  const close = dialog.getByRole('button', { name: '关闭', exact: true });
  const region = dialog.getByRole('region', { name: '图表查看区域' });
  const image = dialog.getByRole('img', { name: 'Mermaid 图表' });
  const snapshot = () => page.evaluate(() => {
    const { store, view } = window.editorAcceptance;
    const { session, draft } = store.getState();
    const editor = view();
    return { source: draft.content.source, version: session.localVersion, id: session.sessionId, selection: editor.state.selection.main.head };
  });
  const original = await snapshot();
  const body = page.getByRole('textbox', { name: '笔记正文' });
  const pane = page.locator('.markdown-panes');
  const sourceMode = () => pane.getAttribute('data-mode');
  const equalDraft = (before, after) => before.source === after.source && before.version === after.version && before.id === after.id;
  const isFocused = locator => locator.evaluate(element => element === document.activeElement);
  const inlineImage = good.getByRole('img', { name: 'Mermaid 图表' });
  await inlineImage.waitFor();
  const url = await inlineImage.getAttribute('src');
  const inlineWidth = (await inlineImage.boundingBox()).width;
  await inlineImage.scrollIntoViewIfNeeded();
  await screenshot('mermaid-inline-dark');
  await zoom.focus();
  await page.keyboard.press('Enter');
  await image.waitFor();
  await image.evaluate(element => element.decode());
  check('large viewer renders the same decoded sanitized image at larger size', (await image.getAttribute('src')) === url && (await image.boundingBox()).width > inlineWidth);
  check('viewer initially focuses close', await isFocused(close));
  await screenshot('mermaid-viewer-dark');
  await page.keyboard.press('Shift+Tab');
  check('modal keeps reverse Tab on the diagram scroll region', await isFocused(region));
  await page.keyboard.press('Tab');
  check('modal cycles focus back to close', await isFocused(close));
  const scale = dialog.getByRole('button', { name: '200% 缩放' });
  await scale.click();
  check('200% makes the actual image horizontally scrollable', await region.evaluate(element => element.querySelector('img').offsetWidth >= 1.95 * element.clientWidth && element.scrollWidth > element.clientWidth));
  await region.focus();
  await page.keyboard.press('ArrowRight');
  await page.waitForFunction(() => document.querySelector('.mermaid-viewer-scroll')?.scrollLeft > 0);
  check('zoom region scrolls using the keyboard', true);
  await scale.click();
  check('disabling zoom fits image width again', await region.evaluate(element => element.scrollWidth === element.clientWidth));
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'hidden' });
  check('Escape restores focus and leaves split view and draft unchanged', await isFocused(zoom) && await sourceMode() === 'split' && equalDraft(original, await snapshot()));

  const ime = await body.evaluate(input => {
    const { store, view } = window.editorAcceptance;
    input.focus();
    input.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
    const before = view().state.selection.main.head;
    document.querySelector('.preview-mermaid-actions button:last-child').click();
    const result = store.getState().session.composing && view().state.selection.main.head === before && document.activeElement === input;
    input.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true }));
    return result;
  });
  check('candidate composition blocks Mermaid navigation without stealing focus', ime);
  await page.waitForFunction(() => !window.editorAcceptance.store.getState().session.composing);
  await returnSource(good).click();
  const split = await snapshot();
  check('split navigation focuses the original fence in normalized CodeMirror text', split.selection === original.source.replaceAll('\r\n', '\n').indexOf('```mermaid') && await isFocused(body) && await sourceMode() === 'split');
  check('split navigation keeps the same draft, session and version', equalDraft(original, split));

  await page.evaluate(() => window.editorAcceptance.settings.getState().change({ inputMode: 'compatible' }));
  await selectMarkdownDisplay(page, '阅读预览');
  await page.setViewportSize({ width: 520, height: 600 });
  await page.evaluate(() => document.documentElement.dataset.theme = 'light');
  await zoom.click();
  await image.waitFor();
  const narrow = await dialog.boundingBox();
  check('light narrow dialog stays inside the viewport', narrow.x > 0 && narrow.x + narrow.width < 520 && narrow.y >= 0 && narrow.y + narrow.height <= 600);
  await screenshot('mermaid-viewer-narrow-light');
  await close.click();
  await dialog.waitFor({ state: 'hidden' });
  check('close button returns focus in reading mode', await isFocused(zoom));
  await bad.getByRole('alert').waitFor();
  check('invalid Mermaid retains its code and has no zoom action', await bad.getByText('this is not a diagram', { exact: true }).isVisible() && await bad.getByRole('button', { name: '放大图表' }).count() === 0);
  await returnSource(bad).click();
  await body.waitFor();
  const reading = await snapshot();
  check('reading jumps to the nested tilde fence and focuses compatible input', reading.selection === original.source.replaceAll('\r\n', '\n').indexOf('~~~mermaid') && await isFocused(body) && await sourceMode() === 'source');
  const visible = await body.evaluate(async input => {
    const view = window.editorAcceptance.view();
    const api = await import('/src/editor/nativeMarkdownNavigation.ts');
    if (view.dom.classList.contains('cm-native-live')) {
      const row = api.withNativeTextGeometry(input, at => at(input.selectionStart, input.selectionStart));
      const scroller = view.scrollDOM, bounds = scroller.getBoundingClientRect();
      return { scroll: scroller.scrollTop, top: row.top - bounds.top, bottom: row.bottom - bounds.top, height: scroller.clientHeight };
    }
    const { top, lineHeight } = api.nativeCaretGeometry(input);
    return { scroll: input.scrollTop, top: top - input.scrollTop, bottom: top + lineHeight - input.scrollTop, height: input.clientHeight };
  });
  check(`jump actually scrolls the compatible caret into the visible pane: ${JSON.stringify(visible)}`,
    visible.scroll > 0 && visible.top >= -1 && visible.bottom <= visible.height + 1);
  check('navigation does not create a content undo or an edited draft', equalDraft(original, reading) && await page.getByRole('button', { name: '撤销编辑' }).isDisabled());
  await screenshot('mermaid-return-source');

  await selectMarkdownDisplay(page, '分栏');
  await returnSource(good).waitFor();
  const stale = await page.evaluate(() => {
    const { store, view } = window.editorAcceptance;
    const button = document.querySelector('.preview-mermaid-actions button:last-child');
    const version = store.getState().session.localVersion;
    view().dispatch({ changes: { from: 0, insert: '前缀\n\n' }, selection: { anchor: 0 } });
    button.click();
    return store.getState().session.localVersion > version && view().state.selection.main.head === 0;
  });
  check('stale preview cannot reposition source after the version advances', stale);
  await returnSource(good).click();
  const fresh = await snapshot();
  check('updated preview jumps to the remapped fence', fresh.selection === fresh.source.replaceAll('\r\n', '\n').indexOf('```mermaid'));
  await page.getByRole('button', { name: '撤销编辑' }).click();
  check('existing single undo still removes only the prefix change', (await snapshot()).source === original.source);
}
