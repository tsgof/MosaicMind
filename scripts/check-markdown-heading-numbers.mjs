import { correctHeadingNumbers, numberedHeadingsSource, readHeadingNumbers } from './markdown-heading-number-fixture.mjs';
import { selectMarkdownDisplay } from './select-markdown-display.mjs';

export async function checkMarkdownHeadingNumbers(page, check, shot) {
  if (process.argv.includes('--heading-numbers-negative-control')) {
    let intercepted = false;
    await page.route('**/src/editor/previewHeadingNumber.css*', async route => {
      const response = await route.fetch(), original = await response.text();
      const body = original.replace('content: attr(data-heading-number)', 'content: none');
      intercepted ||= body !== original;
      await route.fulfill({ response, body });
    });
    await page.reload();
    if (!intercepted) throw new Error('Heading numbers negative control did not intercept the rendering rule');
  }
  await page.evaluate(source => {
    const view = window.editorAcceptance.view();
    view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: source }, selection: { anchor: 5, head: 8 } });
    window.headingNumbersView = view;
  }, numberedHeadingsSource);
  const headings = page.locator('.markdown-preview-body :is(h1,h2,h3,h4,h5,h6)');
  const toc = page.getByRole('navigation', { name: '自动目录' });
  const ids = () => headings.evaluateAll(nodes => nodes.map(node => [node.id, node.textContent]));
  const linkTargets = () => toc.getByRole('link').evaluateAll(nodes => nodes.map(node => [node.getAttribute('href'), node.textContent]));
  const current = () => page.evaluate(() => {
    const { store, view } = window.editorAcceptance, { session } = store.getState();
    const { main } = view().state.selection;
    return { source: session.draft.content.source, sessionId: session.sessionId, localVersion: session.localVersion,
      revision: session.baseRevision, anchor: main.anchor, head: main.head, sameView: view() === window.headingNumbersView };
  });
  await headings.last().waitFor();
  await toc.waitFor();
  const before = await current(), originalIds = await ids(), originalLinks = await linkTargets();
  check('headings render normally by default with existing TOC links', (await readHeadingNumbers(page)).length === 0 && originalIds.length === 5 && originalLinks.length === 5);
  const settings = page.getByRole('button', { name: '页面与阅读', exact: true });
  const toggle = page.getByRole('checkbox', { name: '预览标题编号', exact: true });
  await settings.click();
  check('numbering defaults off in the real settings panel', !await toggle.isChecked());
  await toggle.focus(); await page.keyboard.press('Space');
  check('split paints the derived visible numbering in order with skipped levels and duplicates', correctHeadingNumbers(await readHeadingNumbers(page)));
  check('toggle keeps keyboard focus and does not change source, revision, history input or selection', await toggle.evaluate(el => el === document.activeElement) && JSON.stringify(await current()) === JSON.stringify(before));
  await settings.click();
  check('heading accessible names, text, IDs and TOC targets remain unchanged', await page.getByRole('heading', { name: '重复标题', exact: true }).count() === 2 && JSON.stringify(await ids()) === JSON.stringify(originalIds) && JSON.stringify(await linkTargets()) === JSON.stringify(originalLinks));
  await shot('heading-numbers-split-dark');
  await selectMarkdownDisplay(page, '源码');
  check('source mode does not render heading numbers', (await readHeadingNumbers(page)).length === 0 && (await current()).source === numberedHeadingsSource);
  await selectMarkdownDisplay(page, '即时编辑');
  check('live editor does not render preview numbers', (await readHeadingNumbers(page)).length === 0 && (await current()).sameView);
  await page.setViewportSize({ width: 560, height: 700 });
  await page.evaluate(() => document.documentElement.dataset.theme = 'light');
  await selectMarkdownDisplay(page, '阅读预览');
  check('reading mode paints numbering at a narrow light viewport', correctHeadingNumbers(await readHeadingNumbers(page)));
  await shot('heading-numbers-reading-light');
  const child = toc.getByRole('link', { name: '跳级子节', exact: true });
  await child.focus(); await page.keyboard.press('Enter');
  check('numbered heading is still the original keyboard navigation target', await headings.nth(1).evaluate(node => node === document.activeElement && node.textContent === '跳级子节'));
  await settings.click(); await toggle.uncheck();
  check('turning numbers off retains original text, anchor, source and session', (await readHeadingNumbers(page)).length === 0 && JSON.stringify(await ids()) === JSON.stringify(originalIds) && (await current()).sessionId === before.sessionId && (await current()).localVersion === before.localVersion);
  await toggle.check();
  await settings.click();
  await selectMarkdownDisplay(page, '分栏');
  await page.evaluate(() => {
    const view = window.editorAcceptance.view(), at = view.state.doc.toString().indexOf('## 重复标题');
    view.dispatch({ changes: { from: at, insert: '## 新章节\n\n' } });
  });
  await page.getByRole('heading', { name: '新章节', exact: true }).waitFor();
  check('source edits recompute visible numbering against the current preview', (await readHeadingNumbers(page)).map(({ number }) => number).join() === '1,2,2.1,2.2,2.2.1,3');
  await page.getByRole('button', { name: '撤销编辑', exact: true }).click();
  await page.getByRole('heading', { name: '新章节', exact: true }).waitFor({ state: 'detached' });
  check('one undo reverses only the source edit, not the preference', (await current()).source === numberedHeadingsSource && correctHeadingNumbers(await readHeadingNumbers(page)));
  const exportHtml = await page.evaluate(async source => {
    const { analyzeMarkdown } = await import('/src/services/markdownPipeline.ts');
    const { renderMarkdownHtml } = await import('/src/services/markdownFormatExport.ts');
    return renderMarkdownHtml(analyzeMarkdown(source).tree);
  }, numberedHeadingsSource);
  check('HTML export retains unnumbered original headings', exportHtml.includes('>重复标题</h2>') && !exportHtml.includes('data-heading-number'));
}
