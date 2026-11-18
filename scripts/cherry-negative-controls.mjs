import assert from 'node:assert/strict';
import { configureMermaidNegativeControls } from './check-markdown-mermaid-viewer.mjs';
import { configureImageNegativeControls } from './check-markdown-images.mjs';
import { disableReadingHighlight } from './check-markdown-object-actions.mjs';

export async function configureCherryNegativeControls(page, { mermaidOnly }) {
  if (mermaidOnly) await configureMermaidNegativeControls(page);
  if (process.argv.includes('--reading-highlight-negative-control')) await disableReadingHighlight(page);
  if (process.argv.includes('--rich-paste-negative-control')) {
    await page.route('**/src/editor/richPasteConversion.ts', async route => {
      const response = await route.fetch(), original = await response.text();
      const marker = 'const markdown = service.turndown(root);';
      assert.ok(original.includes(marker), 'Negative control must intercept the actual converter');
      await route.fulfill({ response, body: original.replace(marker, 'const markdown = service.turndown(root).replaceAll("**", "");') });
    });
  }
  if (process.argv.includes('--toc-negative-control')) {
    await page.route('**/src/services/markdownToc.ts', async route => {
      const response = await route.fetch(), original = await response.text();
      const marker = 'function renderMarkdownToc(tree, derived, source) {';
      assert.ok(original.includes(marker), 'Negative control must intercept the actual TOC renderer');
      await route.fulfill({ response, body: original.replace(marker, marker + ' return;') });
    });
  }
  if (process.argv.includes('--outline-negative-control')) {
    await page.route('**/src/editor/cherry/quickNavigation.css', async route => {
      const response = await route.fetch(), original = await response.text();
      assert.ok(original.includes('250px'), 'Negative control must intercept actual merged navigation styles');
      await route.fulfill({ response, body: original.replaceAll('250px', '60px') });
    });
  }
  await configureImageNegativeControls(page);
  if (process.argv.includes('--table-negative-control')) {
    await page.route('**/src/editor/markdownTables.ts', async route => {
      const response = await route.fetch(), original = await response.text();
      const start = original.indexOf('function cellSource(value) {'), end = original.indexOf('\n}', start);
      assert.ok(start >= 0 && end > start, 'Negative control must intercept the actual table planner');
      // Only this isolated browser receives the broken planner. No source file
      // or production bundle is modified while other checks are running.
      await route.fulfill({ response, body: original.slice(0, start) + 'function cellSource(value) { return value.trim();' + original.slice(end) });
    });
  }
  if (process.argv.includes('--table-focus-negative-control')) {
    await page.route('**/src/editor/cherry/MarkdownTableEditor.tsx', async route => {
      const response = await route.fetch(), original = await response.text();
      const refresh = original.indexOf('const refresh = () => {'), start = original.indexOf('setActive(', refresh), end = original.indexOf(';', start);
      assert.ok(refresh >= 0 && start > refresh && end > start, 'Focus negative control must intercept the refresh action');
      await route.fulfill({ response, body: original.slice(0, start) + 'setActive({ row: 0, column: 0 })' + original.slice(end) });
    });
  }
}
