import assert from 'node:assert/strict';
import { configureMermaidNegativeControls } from './check-markdown-mermaid-viewer.mjs';
import { configureImageNegativeControls } from './check-markdown-images.mjs';
import { disableReadingHighlight } from './check-markdown-object-actions.mjs';

export async function configureCherryNegativeControls(page, { mermaidOnly }) {
  if (mermaidOnly) await configureMermaidNegativeControls(page);
  if (process.argv.includes('--table-cell-baseline')) {
    await page.route('**/src/editor/usePreviewInlineCell.tsx', async route => {
      const response = await route.fetch(), source = await response.text();
      const entry = 'begin: enabled ? begin : null';
      assert.ok(source.includes(entry));
      await route.fulfill({ response, body: source.replace(entry, 'begin: null') });
    });
  }
  if (process.argv.includes('--table-cell-pending-negative')) {
    await page.route('**/src/editor/usePreviewInlineCell.tsx', async route => {
      const response = await route.fetch(), source = await response.text();
      const guard = 'return holdDocumentEdit(session, pending, { mode: true });';
      assert.ok(source.includes(guard));
      await route.fulfill({ response, body: source.replace(guard, 'return;') });
    });
  }
  if (process.argv.includes('--table-size-stale-negative')) {
    await page.route('**/src/editor/cherry/writingTableSize.ts', async route => {
      const response = await route.fetch(), source = await response.text();
      const guard = '!current() || !canWrite()';
      assert.ok(source.includes(guard));
      await route.fulfill({ response, body: source.replace(guard, '!canWrite()') });
    });
  }
  if (process.argv.includes('--source-search-stale-negative')) {
    await page.route('**/src/editor/markdownRegexSession.ts', async route => {
      const response = await route.fetch(), source = await response.text();
      const reset = 'ranges = [];';
      const body = source.replace(/ranges = \[\];\s*ready = null;\s*message = pattern/, 'ready = null; message = pattern');
      assert.ok(body !== source && source.includes(reset) && source.includes('active.pattern === ready'));
      await route.fulfill({ response, body: body.replace('&& active.pattern === ready', '') });
    });
  }
  if (process.argv.includes('--reading-highlight-negative-control')) await disableReadingHighlight(page);
  if (process.argv.includes('--paste-switch-negative-control')) {
    await page.route('**/src/editor/cherry/richPasteEvent.ts', async route => {
      const response = await route.fetch(), original = await response.text();
      const marker = ' || !view.state.selection.eq(paste.selection)';
      assert.ok(original.includes(marker), 'Negative control must intercept the actual paste selection guard');
      await route.fulfill({ response, body: original.replace(marker, '') });
    });
  }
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
  if (process.argv.includes('--table-drag-negative-control')) {
    await page.route('**/src/editor/usePreviewTableDrag.tsx', async route => {
      const response = await route.fetch(), original = await response.text();
      const marker = /\bto:\s*target\.to\b/u;
      assert.match(original, marker, 'Negative control must intercept the final drag index');
      await route.fulfill({ response, body: original.replace(marker, 'to: current.handle.from') });
    });
  }
  if (process.argv.includes('--table-move-negative-control')) {
    await page.route('**/src/editor/markdownTableMove.ts', async route => {
      const response = await route.fetch(), original = await response.text();
      const marker = 'align: move(table.align, from, to)';
      assert.ok(original.includes(marker), 'Negative control must intercept the column alignment move');
      // Keep the raw and expected alignment in the original order, isolating the UI/source oracle.
      const delimiter = 'index === 1 ? alignmentLine(line, size, from, to)';
      assert.ok(original.includes(delimiter), 'Negative control must intercept the alignment delimiter rendering');
      await route.fulfill({ response, body: original.replace(marker, 'align: table.align').replace(delimiter, 'index === 1 ? line') });
    });
  }
  if (process.argv.includes('--table-edge-negative-control')) {
    await page.route('**/src/editor/usePreviewTableEdge.tsx', async route => {
      const response = await route.fetch(), original = await response.text();
      const marker = 'row: row.rowIndex + 1';
      assert.ok(original.includes(marker), 'Negative control must intercept the rendered row boundary');
      await route.fulfill({ response, body: original.replace(marker, 'row: row.rowIndex + 2') });
    });
  }
  if (process.argv.includes('--table-actions-negative-control')) {
    await page.route('**/src/editor/cherry/useMarkdownObjectActions.ts', async route => {
      const response = await route.fetch(), original = await response.text();
      const marker = 'if (active !== session || active.localVersion !== version || active.draft.content.format !== "markdown" || active.draft.content.source !== source)';
      const start = original.indexOf(marker, original.indexOf('const resolveTableActions'));
      assert.ok(start >= 0, 'Negative control must intercept the direct action snapshot check');
      await route.fulfill({ response, body: original.slice(0, start) + 'if (false)' + original.slice(start + marker.length) });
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
