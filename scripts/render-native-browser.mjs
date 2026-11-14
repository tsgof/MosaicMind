import path from 'node:path';
import { nativeComposition, nativeSelectionAndCopy, visibleNativeText } from './render-native-session.mjs';
import { verifyNativeForms } from './render-native-forms.mjs';
import { verifyVectorGraph } from './vector-graph-browser.mjs';
import { verifyVectorFlow } from './vector-flow-browser.mjs';
import { verifyVectorTopics } from './vector-topic-browser.mjs';

export async function verifyNativeRendering(page, out, check) {
  await page.evaluate(() => window.mountPersistentVectorEditors());
  const host = page.locator('#vector-editor-fixture');
  await host.getByRole('button', { name: 'SVG 100k', exact: true }).click();
  const title = host.getByRole('textbox', { name: '笔记标题', exact: true });
  await nativeComposition(page, title, out, check, 'title');
  await visibleNativeText(page, title, check, 'title');
  for (const mode of ['standard', 'compatible']) {
    await host.getByRole('button', { name: '设置', exact: true }).click();
    await host.getByRole('dialog', { name: '工作台设置' }).getByRole('combobox').first().selectOption(mode);
    await host.getByRole('button', { name: '关闭设置', exact: true }).click();
    await host.getByRole('button', { name: '源码', exact: true }).click();
    const editor = host.locator(mode === 'standard' ? '.cm-content' : '.markdown-native-input');
    await editor.waitFor();
    await editor.evaluate(node => { window.nativeEditorWitness = node; });
    await nativeComposition(page, editor, out, check, mode);
    await nativeSelectionAndCopy(page, editor, check, mode);
    await editor.focus(); await page.keyboard.press('Control+End'); await page.keyboard.insertText(' exact native change');
    await page.keyboard.press('Control+s');
    await page.waitForFunction(() => window.vectorPersistentEditors.store.getState().saveStatus === 'saved');
    check(`${mode}: saved exact source with SQLite CAS`, await page.evaluate(async () => {
      const s = window.vectorPersistentEditors, draft = s.store.getState().draft;
      const saved = await s.repository.get(s.notes.small.id);
      return saved.content.source === draft.content.source && saved.content.source.endsWith(' exact native change') && saved.revision > 1;
    }));
    for (const name of ['分栏', '即时编辑', '源码']) {
      await host.getByRole('button', { name, exact: true }).click();
      check(`${mode} ${name}: retains editor instance`, await editor.evaluate(node => node === window.nativeEditorWitness));
    }
    await host.getByRole('button', { name: '阅读预览', exact: true }).click();
    const preview = host.locator('.markdown-preview-body'); await preview.waitFor();
    await visibleNativeText(page, preview, check, `${mode} preview`);
    await page.screenshot({ path: path.join(out, `${mode}-reading-native.png`) });
    await host.getByRole('button', { name: '阅读预览', exact: true }).click();
    await host.getByRole('button', { name: '撤销编辑', exact: true }).click();
    await page.waitForFunction(() => { const s = window.vectorPersistentEditors; return s.store.getState().draft.content.source === s.source100k; });
    check(`${mode}: cross-mode history and instance survive save`, await editor.evaluate(node => node === window.nativeEditorWitness));
    await host.getByRole('button', { name: '源码', exact: true }).click();
    await visibleNativeText(page, editor, check, `${mode} editor`);
    await page.emulateMedia({ forcedColors: 'active' });
    await visibleNativeText(page, editor, check, `${mode} forced colors`);
    await page.screenshot({ path: path.join(out, `${mode}-high-contrast.png`) });
    await page.emulateMedia({ forcedColors: 'none' });
    for (const theme of ['light', 'dark']) {
      await page.evaluate(theme => { document.documentElement.dataset.theme = theme; }, theme);
      await visibleNativeText(page, editor, check, `${mode} ${theme}`);
      await page.screenshot({ path: path.join(out, `${mode}-${theme}.png`) });
    }
    await page.setViewportSize({ width: 720, height: 1000 });
    await page.evaluate(() => { document.documentElement.style.zoom = '1.5'; });
    const navigation = host.locator('.global-views [role="tab"]:enabled');
    check(`${mode}: narrow navigation includes document and standalone map`, await host.getByRole('tab', { name: '文档', exact: true }).isEnabled() && await host.getByRole('tab', { name: '思维导图', exact: true }).isEnabled());
    for (const tab of await navigation.all()) {
      await tab.focus();
      check(`${mode}: zoomed navigation remains reachable without overlapping controls`, await tab.evaluate(node => {
        const box = node.getBoundingClientRect();
        return document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2)?.closest('[role="tab"]') === node;
      }));
    }
    await page.screenshot({ path: path.join(out, `${mode}-narrow-150.png`) });
    check(`${mode}: scaled editor stays within viewport`, await editor.evaluate(node => { const b = node.getBoundingClientRect(); return b.width > 100 && b.left >= -1 && b.right <= innerWidth + 1; }));
    await page.evaluate(() => { document.documentElement.style.zoom = ''; });
    await page.setViewportSize({ width: 1440, height: 950 });
    const showNavigation = host.getByRole('button', { name: '显示导航', exact: true });
    if (await showNavigation.isVisible()) await showNavigation.click();
  }
  await host.getByRole('button', { name: 'SVG Decorated legacy', exact: true }).click();
  const legacy = host.locator('.tiptap'); await legacy.waitFor();
  await legacy.evaluate(node => { window.nativeLegacyWitness = node; });
  await nativeComposition(page, legacy, out, check, 'legacy');
  await nativeSelectionAndCopy(page, legacy, check, 'legacy');
  await visibleNativeText(page, legacy, check, 'legacy decorated');
  check('legacy retains list numbering, bullets, quote, code, rule and its original JSON format', await legacy.locator('ol').getAttribute('start') === '7' && await legacy.locator('ul,blockquote,pre,hr').count() === 4 && await page.evaluate(() => window.vectorPersistentEditors.store.getState().draft.content.format === 'tiptap'));
  await page.screenshot({ path: path.join(out, 'legacy-native.png') });
  await page.evaluate(() => window.unmountPersistentVectorEditors());
  await verifyNativeForms(page, out, check);
  await verifyVectorGraph(page, out, check);
  await verifyVectorFlow(page, out, check);
  // Original standalone map: SVG shapes with native text editing.
  await page.evaluate(() => window.remountVectorShell());
  await page.getByRole('tab', { name: '思维导图', exact: true }).click();
  await page.getByRole('button', { name: '新建独立导图', exact: true }).last().click();
  const topic = page.locator('.map-topic-root'); await topic.dblclick();
  const topicInput = page.locator('.map-topic-input'); await topicInput.fill('SVG主题编辑'); await topicInput.blur();
  await verifyVectorTopics(page, out, check);
}
